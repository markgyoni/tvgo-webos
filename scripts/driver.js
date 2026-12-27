// Opens the built app in a Chromium and presses its keys, and runs the stand-in for Telekom. For browsers.js and pictures.js.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BROWSERS, browser } from './browser-versions.js';

export const root = new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const shots = join(root, 'dist', 'shots');
const KEY = { ok: 13, back: 461, left: 37, up: 38, right: 39, down: 40, channelUp: 33, channelDown: 34 };
export const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
mkdirSync(shots, { recursive: true });

// Unzip LG's download here; its licence has to be accepted on LG's site.
const SIMULATOR = join(homedir(), '.cache', 'tvgo-webos', 'simulator-26', 'webOS_TV_26_Simulator_1.5.0', 'webOS_TV_26_Simulator_1.5.0.exe');

export async function open(b, lang) {
  if (b.simulator) return openSimulator(b);
  const profile = mkdtempSync(join(tmpdir(), 'tvgo-browser-'));
  const p = spawn(await browser(b), ['--headless', '--disable-gpu', '--mute-audio', '--no-first-run', '--autoplay-policy=no-user-gesture-required', '--window-size=1920,1080', '--lang=' + lang,
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
  let port;
  for (let i = 0; i < 100 && !port; i++) { await wait(100); try { port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* not yet */ } }
  if (!port) throw new Error('browser did not start');
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
  return attach(b, page, (send) => send('Page.navigate', { url: pathToFileURL(join(root, 'dist/app/index.html')).href }), async (send) => {
    const gone = new Promise((ok) => p.on('exit', ok));
    send('Browser.close').catch(() => undefined); // no answer: it is gone
    await Promise.race([gone, wait(3000)]);
    p.kill();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows still holds a file; it is in the temp folder */ }
  });
}

async function openSimulator(b) {
  const p = spawn(SIMULATOR, [join(root, 'dist', 'app'), '--remote-debugging-port=9333'], { stdio: 'ignore' });
  let page;
  for (let i = 0; i < 150 && !page; i++) {
    await wait(200);
    try { page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((t) => /dist\/app\/index\.html/.test(t.url)); } catch { /* not yet */ }
  }
  if (!page) { spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); throw new Error('the Simulator did not open the app'); }
  // It remembers the choices of the last run.
  return attach(b, page, async (send) => {
    await send('Runtime.evaluate', { expression: `localStorage.clear(); localStorage.setItem('language', 'hu')` });
    await send('Page.reload');
  }, async () => {
    // It is several processes; ending the first leaves the others behind.
    spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' });
    await wait(1000);
  });
}

export const STUCK = 'the browser stopped answering';
/** Talks to a page. `begin` opens the app in it, `end` closes the program. */
async function attach(b, page, begin, end) {
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onclose = () => pending.forEach(([, no]) => no(new Error('the page went away')));
  let id = 0;
  const pending = new Map(), errors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { const [ok, no] = pending.get(d.id); pending.delete(d.id); if (d.error) no(new Error(d.error.message)); else ok(d.result); }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value || a.description).join(' '));
  };
  // Chromium 87's page sometimes crashes, and then nothing answers any more.
  const send = (method, params = {}) => new Promise((ok, no) => {
    if (ws.readyState !== 1) return no(new Error('the page went away'));
    const late = setTimeout(() => no(new Error(STUCK)), 30000), done = (then) => (v) => { clearTimeout(late); then(v); };
    pending.set(++id, [done(ok), done(no)]);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (r.exceptionDetails) throw new Error(expression + ': ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  // Chromium 79 has no "?.".
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.$text = (s, from) => { const e = (from || document).querySelector(s); return e ? e.textContent : ''; }` });
  // The Simulator fits the TV's 1920x1080 to its own window.
  if (!b.simulator) await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await begin(send);
  return {
    run, errors, send,
    async key(name) {
      const windowsVirtualKeyCode = KEY[name] ?? 48 + Number(name);
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode });
    },
    /** Points at an element, by selector and text, and clicks it. */
    async click(selector, text = '', along = .5) {
      const at = await run(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((x) => x.textContent.includes(${JSON.stringify(text)})); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width * ${along}, r.top + r.height / 2]; })()`);
      if (!at) throw new Error(`nothing to click: ${selector} ${text}`);
      const mouse = (type, more) => send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], ...more });
      await mouse('mouseMoved', {});
      const on = { button: 'left', clickCount: 1 };
      await mouse('mousePressed', on);
      await mouse('mouseReleased', on);
    },
    /** Holds the button down from one place to another; `drop` lets it go. */
    async drag(from, to) {
      const mouse = (type, [x, y], more) => send('Input.dispatchMouseEvent', { type, x, y, ...more }), on = { button: 'left', buttons: 1, clickCount: 1 };
      await mouse('mouseMoved', from, {}); await mouse('mousePressed', from, on);
      for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', [0, 1].map((k) => from[k] + (to[k] - from[k]) * i / 8), on); await wait(30); }
      return { drop: () => mouse('mouseReleased', to, { button: 'left', clickCount: 1 }) };
    },
    hover: (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }),
    wheel: (x, y, deltaY) => send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY }),
    type: (text) => send('Input.insertText', { text }),
    async until(what, expression, ms = 10000) {
      for (const end = Date.now() + ms; Date.now() < end; await wait(60)) if (await run(expression)) return;
      throw new Error(`waited for: ${what}. ${errors.length ? 'Errors: ' + errors.join().slice(0, 400) : 'Screen says: ' + (await run('document.body.innerText')).slice(0, 200)}`);
    },
    async shot(name) { writeFileSync(join(shots, `${b.chromium}-${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); },
    close: () => end(send),
  };
}

let phase = 0;
/** Runs the service with the stand-in while the job lasts. The job gets a function that writes to its standard input. */
export async function withService(args, job) {
  const s = spawn(process.execPath, [join(root, 'dist/test/fake.cjs'), ...args], { stdio: ['pipe', 'pipe', 'inherit'] });
  let out = '';
  const log = `service-${++phase}.log`;
  s.stdout.on('data', (d) => { out += d; });
  for (let i = 0; i < 50 && !out.includes(' on, node'); i++) await wait(100);
  if (s.exitCode !== null) throw new Error('the service did not start; is another one running?\n' + out);
  try { return await job((line) => s.stdin.write(line + '\n')); } finally { s.kill(); writeFileSync(join(root, 'dist', log), out); }
}
