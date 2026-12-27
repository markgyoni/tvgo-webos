// webOS runs this in every page that the app opens, also in other people's: the TV looks for it at webOSUserScripts/userScript.js.
// It is what brings the login back from Telekom's own page. It reads nothing that is typed there: only the address that the login ends on.
import { APP_ID, PORT } from '../../shared/api';

declare global { interface Window { serviceBridge?: { onservicecallback: (answer: string) => void; call(address: string, body: string): void } } }

/** Back to the app, which is the first page of the history. It starts again from there. */
function leave(): void {
  if (history.length > 1) history.go(1 - history.length);
  setTimeout(() => window.close(), 5000);
}

/** Starts the service, which stopped with the app's page, and tells where it is. */
function service(): Promise<string> {
  const at = `http://127.0.0.1:${PORT}`, Bridge = (window as unknown as { PalmServiceBridge?: new () => NonNullable<Window['serviceBridge']> }).PalmServiceBridge;
  if (!Bridge) return Promise.resolve(at);
  return new Promise((ok, no) => {
    const bridge = window.serviceBridge = new Bridge(); // kept: the service runs while this subscription lives
    bridge.onservicecallback = (answer) => { const d = JSON.parse(answer) as { returnValue?: boolean; key?: string }; if (d.returnValue) ok(`${at}/${d.key}`); else no(new Error(answer)); };
    bridge.call(`luna://${APP_ID}.service/start`, '{"subscribe":true}');
    setTimeout(no, 15000, new Error('no answer'));
  });
}

function finish(): void {
  const address = location.href;
  // The login does not stay in the history, and the page's own text is of no use to anyone.
  history.replaceState(null, '', location.pathname);
  document.documentElement.style.background = '#131217';
  if (document.body) document.body.style.display = 'none';
  // The app tells how it went.
  service().then((at) => fetch(at + '/api/finish-login', { method: 'POST', body: JSON.stringify({ address }) })).then(leave, leave);
}

/** Telekom's page only knows the pointer and a keyboard's Tab. */
function onKey(e: KeyboardEvent): void {
  if (e.keyCode === 461) { e.preventDefault(); return leave(); }
  const step = e.keyCode === 40 ? 1 : e.keyCode === 38 ? -1 : 0, at = document.activeElement;
  if (!step || at instanceof HTMLSelectElement) return;
  const items = Array.from(document.querySelectorAll<HTMLElement>('input, button, a[href], select, textarea')).filter((x) => x.tabIndex >= 0 && x.offsetParent !== null && !(x as HTMLInputElement).disabled);
  const next = items[at instanceof HTMLElement && items.indexOf(at) >= 0 ? items.indexOf(at) + step : 0];
  if (next) { e.preventDefault(); next.focus(); }
}

// Not in the app itself, nor in frames such as reCAPTCHA's.
if (window === window.top && /^https?:$/.test(location.protocol)) {
  document.addEventListener('keydown', onKey, true);
  // The second address is the stand-in for Telekom in the tests.
  if (/^https:\/\/player\.telekomtvgo\.hu\/robots\.txt|^http:\/\/127\.0\.0\.1:\d+\/robots\.txt/.test(location.href)) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', finish); else finish();
  }
}
