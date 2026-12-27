import { createEffect, createResource, createSignal, onCleanup, Show } from 'solid-js';
import { api, leave, log } from './api';
import { Qr } from './CodeScreen';
import { t } from './i18n';
import { useLayer } from './nav';
import { explain } from './player';
import { enter, setChecking } from './state';
import { setProblem } from './watch';

/** Log in here, on Telekom's own page, or with a phone. */
export function Login() {
  let root!: HTMLDivElement;
  useLayer(() => root, leave);
  const [page] = createResource(async () => {
    try { return await api.loginPage(); } catch (e) { setProblem({ ...explain(e), retrying: false }); return undefined; }
  });
  const [opening, setOpening] = createSignal(false), [failed, setFailed] = createSignal(false);
  createEffect(() => { if (opening()) setFailed(false); });
  async function here(): Promise<void> {
    if (opening()) return;
    setOpening(true);
    setProblem(null);
    // From there userScript.ts brings the login back, and the app starts again.
    try { location.href = (await api.beginLogin()).address; } catch (e) {
      log('login page: ' + (e as Error).message);
      setProblem({ ...explain(e), retrying: false });
      setOpening(false);
    }
  }
  let checking = false;
  const timer = setInterval(look, 2000);
  async function look(): Promise<void> {
    if (checking || opening()) return;
    checking = true;
    try { const s = await api.status(); setFailed(s.loginFailed); if (s.loggedIn) await enter(); } catch (e) { /* tried again in two seconds */ }
    checking = false;
  }
  void look();
  onCleanup(() => clearInterval(timer));

  return <div class="login" ref={root}>
    <div class="how">
      <h1>{t('loginTitle')}</h1>
      <p>{t('loginHere')}</p>
      <Show when={failed()}><p class="trouble" role="alert">{t('loginFailed')}</p></Show>
      <button data-nav data-first class="main" onClick={here}>{t(opening() ? 'loading' : 'loginTitle')}</button>
      <button data-nav onClick={() => setChecking(true)}>{t('check')}</button>
    </div>
    <div class="scan">
      <Show when={page()}>{(p) => <>
        <p>{t('loginPhone')}</p>
        <Qr text={p().qr} />
        <p>{p().address}</p>
        <p>{t('loginCode')}: <b class="code">{p().code}</b></p>
      </>}</Show>
    </div>
  </div>;
}
