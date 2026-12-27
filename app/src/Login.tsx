import { createEffect, createResource, onCleanup, Show } from 'solid-js';
import { api, leave } from './api';
import { CodeScreen } from './CodeScreen';
import { t } from './i18n';
import { refocus, useLayer } from './nav';
import { explain } from './player';
import { enter, setChecking } from './state';
import { setProblem } from './watch';

export function Login() {
  let root!: HTMLDivElement;
  useLayer(() => root, leave);
  const [page] = createResource(async () => {
    try { return await api.loginPage(); } catch (e) { setProblem({ ...explain(e), retrying: false }); return undefined; }
  });
  // The button comes with the code, after the screen itself.
  createEffect(() => { if (page()) queueMicrotask(refocus); });
  let checking = false;
  const timer = setInterval(async () => {
    if (checking) return;
    checking = true;
    try { if ((await api.status()).loggedIn) await enter(); } catch (e) { /* tried again in two seconds */ }
    checking = false;
  }, 2000);
  onCleanup(() => clearInterval(timer));

  return <div class="login" ref={root}>
    <Show when={page()}>{(p) => <CodeScreen page={p()} heading="loginTitle" about="loginOpen"><button data-nav onClick={() => setChecking(true)}>{t('check')}</button></CodeScreen>}</Show>
  </div>;
}
