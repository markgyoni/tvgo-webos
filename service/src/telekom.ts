// Telekom's web API ("bifrost"). The provider protocol is ported from plugin.video.simplego
// (GPL-3.0-or-later, (C) 2026 lmipsum).
import { URLSearchParams } from 'url';
import { Answer, CHROME, Http } from './http';
import { Log } from './log';
import { Account, Store } from './state';
import { DAY, EngineError, sha256, uuid } from './util';

export const BASE = 'https://player.telekomtvgo.hu';
const CONSTS = ['BFF_BASE_URL', 'NATCO_KEY', 'CMS_CONFIGURATION_API_KEY', 'APP_VERSION'];

export type Params = Record<string, string>;
export interface Telekom {
  base: string;
  deviceId(): string;
  /** The key that the parental lock's PIN is encrypted with. */
  pinKey(): Promise<string>;
  /** With a body it is a POST, unless another method is given. */
  bff(path: string, flow: string, step: string, params?: Params, token?: string, account?: Account, body?: unknown, method?: string): Promise<Answer>;
}

export function parse<T>(r: Answer, path: string): T {
  if (r.status >= 400) throw new EngineError('telekom', `${path}: HTTP ${r.status} ${r.text().slice(0, 300)}`, { status: r.status });
  return (r.body.length ? JSON.parse(r.text()) : {}) as T;
}

function accountDetails(a: Account): string {
  const d: Record<string, unknown> = {
    accountType: a.account_type, userId: a.user_id, recordingEnabledDVR: a.is_recording_enabled, channelMapId: a.channelMap_id,
    rightsGroupIds: a.rightsGroup_ids, releaseSlot: a.release_slot, accountId: a.account_id,
  };
  const vod = (a.managed_settings || {})['TVSOA-setting-VodEnabled'];
  if (vod) d.vodEnabled = vod;
  // Header values must be ASCII.
  return JSON.stringify(d).replace(/[^\x20-\x7e]/g, (x) => '\\u' + ('000' + x.charCodeAt(0).toString(16)).slice(-4));
}

export function createTelekom(http: Http, store: Store, log: Log, base: string): Telekom {
  const st = store.data;

  /** Reads the keys that Telekom's web page gives its own client. */
  async function bootstrap(fresh?: boolean): Promise<Record<string, string>> {
    if (!fresh && st.consts && st.device_id && Date.now() - (st.config_at || 0) < DAY) return st.consts;
    const r = await http.request('GET', base + '/epg');
    if (r.status >= 400) throw new EngineError('telekom', 'Startup page: HTTP ' + r.status);
    const cookies: Record<string, string> = {};
    (r.headers['set-cookie'] || []).forEach((l) => { const m = l.match(/^([^=]+)=([^;]*)/); if (m) cookies[m[1]!.trim()] = m[2]!; });
    const m = r.text().match(/window\.APP_CONSTANTS\s*=\s*(\{[\s\S]*?\})\s*<\/script>/);
    const live = (m ? JSON.parse(m[1]!) : {}) as Record<string, string>;
    const consts: Record<string, string> = {};
    CONSTS.forEach((k) => {
      const v = live[k] || (st.consts || {})[k];
      if (!v) throw new EngineError('telekom', 'Startup page has no ' + k);
      consts[k] = v;
    });
    st.consts = consts;
    const key = r.text().match(/"rsaPublicKey"\s*:\s*"([^"]+)"/);
    if (key) st.pin_key = key[1]!.replace(/\\u002F|\\\//g, '/');
    st.device_id = st.device_id || cookies.deviceId || uuid();
    st.session_id = cookies.sessionId || st.session_id || uuid();
    st.device_uuid = st.device_uuid || uuid();
    st.config_at = Date.now();
    store.save();
    log('startup page OK, web client ' + consts.APP_VERSION);
    return consts;
  }

  return {
    base,
    deviceId: () => st.device_id || '',
    async pinKey() {
      if (!st.pin_key) await bootstrap(true);
      if (!st.pin_key) throw new EngineError('telekom', 'Startup page has no PIN key');
      return st.pin_key;
    },
    async bff(path, flow, step, params, token, account, body, method) {
      const c = await bootstrap(), tracking = uuid(), at = String(Date.now());
      const h: Record<string, string> = {
        Accept: 'application/json, text/plain, */*', Origin: base, Referer: base + '/',
        app_key: c.CMS_CONFIGURATION_API_KEY!, app_version: c.APP_VERSION!, 'Device-Id': st.device_id!, 'Device-Name': 'Windows - Chrome',
        'Device-Density': 'xhdpi', tenant: 'tv', 'X-User-Agent': `web|web|Chrome-${CHROME}|${c.APP_VERSION}|1`,
        'X-Call-Type': token ? 'AUTH_USER' : 'GUEST_USER', 'x-tv-flow': flow, 'x-tv-step': step,
        'x-request-session-id': st.session_id!, 'x-request-tracking-id': tracking, 'x-call-time': at,
        'x-txn-id': sha256(tracking + st.session_id + st.device_id + at).slice(0, 32),
      };
      if (token) {
        h.bff_token = token;
        if (account) {
          h['X-Channel-Map-Id'] = String(account.channelMap_id || '');
          h['x-user-id'] = String(account.user_id || '');
          h['x-account-details'] = accountDetails(account);
        }
      }
      const q = new URLSearchParams(Object.assign({ natco_key: c.NATCO_KEY!, app_language: 'hu', natco_code: 'hu' }, params));
      const url = c.BFF_BASE_URL + path + '?' + q;
      if (body === undefined) return http.request(method || 'GET', url, { headers: h });
      h['Content-Type'] = 'application/json';
      return http.request(method || 'POST', url, { headers: h, body: JSON.stringify(body) });
    },
  };
}
