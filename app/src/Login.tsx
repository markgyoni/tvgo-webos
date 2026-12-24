import qrcode from 'qrcode-generator';
import { createEffect, createResource, onCleanup, Show } from 'solid-js';
import { api, leave } from './api';
import { t } from './i18n';
import { refocus, useLayer } from './nav';
import { explain } from './player';
import { enter, setChecking } from './state';
import { setProblem } from './watch';

/** One path for all dark squares: sharp at any size. */
function qrPath(text: string): { size: number; path: string } {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const size = q.getModuleCount();
  let path = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (q.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  return { size, path };
}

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
    <Show when={page()}>{(p) => {
      const qr = qrPath(p().qr);
      return <>
        <div class="how">
          <h1>{t('loginTitle')}</h1>
          <p>{t('loginOpen')}</p>
          <p class="big">{p().address}</p>
          <p>{t('loginCode')}</p>
          <p class="big code">{p().code}</p>
          <button data-nav onClick={() => setChecking(true)}>{t('check')}</button>
        </div>
        <div class="scan">
          <svg viewBox={`-4 -4 ${qr.size + 8} ${qr.size + 8}`} shape-rendering="crispEdges"><path d={qr.path} /></svg>
          <p>{t('loginScan')}</p>
        </div>
      </>;
    }}</Show>
  </div>;
}
