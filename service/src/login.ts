import { URL, URLSearchParams } from 'url';
import { Answer, Http } from './http';
import { Log } from './log';
import { Account, State, Store } from './state';
import { Params, parse, Telekom } from './telekom';
import { DAY, EngineError, HOUR } from './util';

export interface Login {
  loggedIn(): boolean;
  /** Telekom's login page. It ends on robots.txt, with the tokens in the address. */
  url(): Promise<string>;
  /** Accepts the final address of the login page, or a bare refresh token. */
  accept(text: string): Promise<void>;
  /** For a login on the TV: the address to open. Then `finish` works, once. */
  begin(): Promise<string>;
  /** Accepts the final address of a login that was begun on the TV. */
  finish(address: string): Promise<void>;
  /** Whether the last `finish` came to nothing. */
  failed(): boolean;
  /** Forgets the login and frees this device's place on the account. */
  logout(): Promise<void>;
  token(): Promise<string>;
  account(fresh?: boolean): Promise<Account>;
  /** A call as the logged-in user; renews the token or re-adds the device when Telekom asks for it. */
  call<T>(path: string, flow: string, step: string, params?: Params, body?: unknown, method?: string): Promise<T>;
}

export function createLogin(http: Http, store: Store, log: Log, telekom: Telekom, onNewLogin: () => void): Login {
  const st = store.data;
  const plain = (url: string) => url.replace(/&amp;/g, '&');

  async function tenant(): Promise<NonNullable<State['tenant']>> {
    if (!st.tenant || Date.now() - (st.tenant_at || 0) > DAY) {
      st.tenant = parse<NonNullable<State['tenant']>>(await telekom.bff('/tenant/config', 'START_UP', 'CONFIG', { is_sso_enabled: 'true' }), '/tenant/config');
      st.tenant_at = Date.now();
      store.save();
    }
    return st.tenant;
  }

  let renewing: Promise<void> | null = null;
  function renew(): Promise<void> {
    // One at a time: each refresh token works only once.
    if (!renewing) renewing = doRenew().then(() => { renewing = null; }, (e) => { renewing = null; throw e; });
    return renewing;
  }
  async function doRenew(): Promise<void> {
    if (!st.refresh_token) throw new EngineError('notLoggedIn', 'Not logged in');
    const slot = (st.account || {}).sts_slot || st.sts_slot || 'Green';
    let url = plain((await tenant()).refresh_login_url).replace('sts_slot', slot)
      .replace('${refreshToken}', st.refresh_token).replace('${redirectUri}', encodeURIComponent(telekom.base + '/'));
    for (let i = 0; i < 10; i++) {
      const r: Answer = await http.request('GET', url);
      if (!r.headers.location) {
        if (r.status >= 500) throw new EngineError('telekom', 'Login server: HTTP ' + r.status);
        break;
      }
      const next = new URL(r.headers.location, url);
      url = next.href;
      const query = new URLSearchParams(next.search), hash = new URLSearchParams(next.hash.slice(1));
      const get = (k: string) => hash.get(k) || query.get(k);
      const access = get('access_token');
      if (access) {
        st.access_token = access;
        st.refresh_token = get('refresh_token') || st.refresh_token;
        st.access_expires = Date.now() + (Number(get('expires_in')) || 3600) * 1000;
        st.sts_slot = slot;
        store.save();
        log('access token renewed');
        return;
      }
    }
    log('refresh token refused, ended at ' + new URL(url).hostname);
    throw new EngineError('loginExpired', 'The login has expired or was used elsewhere');
  }
  async function token(): Promise<string> {
    if (!st.access_token || (st.access_expires || 0) - 600000 < Date.now()) await renew();
    return st.access_token!;
  }

  async function call<T>(path: string, flow: string, step: string, params?: Params, body?: unknown, method?: string, noReadd?: boolean): Promise<T> {
    const send = async () => telekom.bff(path, flow, step, params, await token(), st.account, body, method);
    let r = await send();
    if (r.status === 401) {
      const removed = r.text().indexOf('device was removed') >= 0;
      if (!removed) { await renew(); r = await send(); }
      else if (!noReadd) { await account(true); r = await send(); }
    }
    return parse<T>(r, path);
  }

  async function account(fresh?: boolean): Promise<Account> {
    if (fresh || !st.account || Date.now() - (st.account_at || 0) > DAY / 4) {
      delete st.account;
      st.account = await call<Account>('/user/account', 'START_UP', 'GET_USER_ACCOUNT', { fresh_login: fresh ? 'true' : 'false' }, undefined, undefined, fresh);
      st.account_at = Date.now();
      if (fresh) delete st.registered;
      store.save();
    }
    return st.account;
  }

  const url = async () => plain((await tenant()).login_url).replace('${redirectUri}', encodeURIComponent(telekom.base + '/robots.txt'));

  let failed = false;
  async function accept(text: string): Promise<void> {
    const s = text.trim(), m = s.match(/refresh_token=([^&#\s]+)/);
    const t = m ? decodeURIComponent(m[1]!) : s;
    if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(t)) throw new EngineError('badAddress', 'No login found in that text');
    st.refresh_token = t;
    delete st.access_token;
    delete st.account;
    failed = false;
    store.save(); // it still counts when the network fails now and the service stops
    onNewLogin();
    try { await renew(); await account(true); } catch (e) {
      if (e instanceof EngineError && e.needLogin) { delete st.refresh_token; store.save(); }
      throw e;
    }
    log('logged in');
  }

  return {
    loggedIn: () => !!st.refresh_token,
    url,
    accept,
    async begin() {
      const address = await url();
      // Without a network the TV would show an error page of its own, with no way back.
      await http.request('GET', address);
      failed = false;
      st.login_begun = Date.now();
      store.save();
      return address;
    },
    async finish(address) {
      const begun = st.login_begun || 0;
      delete st.login_begun;
      store.save();
      if (Date.now() - begun > HOUR) throw new EngineError('badAddress', 'No login was begun');
      try { await accept(address); } catch (e) { failed = !st.refresh_token; throw e; }
    },
    failed: () => failed,
    async logout() {
      // It has to work offline too, or when the device is already gone.
      try { if (st.refresh_token) await call('/setting/devices/' + encodeURIComponent(st.device_id || ''), 'DEVICE_SETTINGS', 'REMOVE_DEVICE', {}, undefined, 'DELETE', true); } catch (e) { log('removing this device: ' + (e as Error).message); }
      delete st.refresh_token;
      delete st.access_token;
      delete st.access_expires;
      delete st.account;
      delete st.account_at;
      delete st.registered;
      store.save();
      onNewLogin();
      log('logged out');
    },
    token,
    account,
    call: (path, flow, step, params, body, method) => call(path, flow, step, params, body, method),
  };
}
