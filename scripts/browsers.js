// Opens the built app in the Chromium of every webOS version, against the stand-in for Telekom, and uses it with the remote's keys.
//   node scripts/browsers.js [chromium version…] [--only=watching|pointer|dragging|extras|own|recovery|login]
//   node scripts/browsers.js --simulator             in LG's webOS 26 Simulator instead (see SIMULATOR)
// Screenshots go to dist/shots/.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BROWSERS, browser } from './browser-versions.js';

const root = new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), shots = join(root, 'dist', 'shots');
const KEY = { ok: 13, back: 461, left: 37, up: 38, right: 39, down: 40, channelUp: 33, channelDown: 34 };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
mkdirSync(shots, { recursive: true });

// Unzip LG's download here; its licence has to be accepted on LG's site.
const SIMULATOR = join(homedir(), '.cache', 'tvgo-webos', 'simulator-26', 'webOS_TV_26_Simulator_1.5.0', 'webOS_TV_26_Simulator_1.5.0.exe');

async function open(b, lang) {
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
  const send = (method, params = {}) => new Promise((ok, no) => { if (ws.readyState !== 1) return no(new Error('the page went away')); pending.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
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
    run, errors,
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

const focus = (selector) => `!!document.activeElement.closest(${JSON.stringify(selector)})`;
const row = (n) => `$text('.number', document.activeElement) === '${n}'`;
const listed = (n) => `!!document.querySelector('.rows') && document.querySelector('.rows').offsetHeight === ${n} * 112`;
const body = (text) => `document.body.innerText.includes(${JSON.stringify(text)})`;

async function watch(b) {
  const p = await open(b, 'hu');
  try {
    await p.until('59 channels', listed(59));
    await p.until('focus on the first channel', row(1));
    await p.key('down'); await p.key('down'); await p.key('down'); await p.key('up');
    await p.until('focus on the third channel', row(3));
    await p.until('what is on', `/\\d\\d:\\d\\d–/.test($text('.about .when')) && $text('.about .plot').includes('miről szól') && document.querySelectorAll('.row').length === document.querySelectorAll('.row .bar').length + 1`);
    await p.shot('channels');
    // Favourites: on channel 3, which was not one.
    await p.key('right'); await p.until('the favourite button', `/^(Kedvenc|Nem kedvenc)$/.test(document.activeElement.textContent)`);
    // Another browser may have been faster: they share one account.
    if (await p.run(`document.activeElement.textContent === 'Kedvenc'`)) await p.key('ok'); await p.until('the star', `!!document.querySelector('.row[data-id="3"] .star') && document.activeElement.textContent === 'Nem kedvenc'`);
    await p.key('left'); await p.until('the row again', focus('.row')); await p.key('left'); await p.until('the categories', focus('.categories'));
    await p.key('down'); await p.key('ok');
    await p.until('only favourites', `document.querySelector('.rows').offsetHeight < 59 * 112 && !!document.querySelector('.row[data-id="3"]') && document.querySelectorAll('.row').length === document.querySelectorAll('.row .number.own .star').length && document.querySelectorAll('.row').length === document.querySelectorAll('.row .star').length`);
    // The viewer's own numbers: channels 2 and 42 were there first, so 3 is the third one by chance too.
    const third = `document.activeElement.dataset.id === '3' && `;
    await p.key('right'); await p.until('the channel used last', third + row(3));
    // Moving, given up half-way: the browsers share one account, and the order is the others' too.
    await p.run(`[...document.querySelectorAll('.actions button')].find((x) => x.textContent === 'Áthelyezés').click()`);
    await p.until('the row to move', `!!document.querySelector('.row.moved') && ` + third + row(3));
    await p.key('up'); await p.key('up'); await p.key('up');
    await p.until('it to be the first', `document.activeElement.getBoundingClientRect().top < 60 && ` + third + row(1));
    await p.shot('moving');
    await p.key('2'); await p.until('it to be the second', third + row(2));
    await p.key('back');
    await p.until('the old order', `document.activeElement.style.top === '224px' && !document.querySelector('.moved') && ` + third + row(3));
    await p.shot('favourites');
    await p.key('ok');
    await p.until('the menu to close', `!document.querySelector('.menu')`);
    if (b.simulator) await p.until('the refusal', body('nincs benne az előfizetésedben'));
    else {
      await p.until('the picture to move', `document.querySelector('video').currentTime > 0.3`);
      await p.until('the banner with the picture size', `/\\d+×\\d+/.test($text('.banner'))`);
      await p.shot('playing');
      await p.key('channelUp');
      await p.until('the first favourite after the last', `$text('.banner .number.own') === '1' && $text('.banner .name') === 'Hírek'`);
    }
    await p.key('4'); await p.key('2');
    await p.until('the typed number', `$text('.typed') === '42'`);
    if (b.simulator) await p.until('the number to go', `!$text('.typed')`);
    else await p.until('channel 42, a favourite', `$text('.banner .number.own') === '2'`);
    if (!b.simulator) {
      await p.key('0');
      await p.until('the previous channel', `$text('.banner .number') === '1'`);
      await p.until('its picture', `/×/.test($text('.banner .picture'))`);
      await p.key('ok'); await p.until('the buttons', `document.activeElement.textContent === 'Szünet'`);
      for (let i = 0; i < 4; i++) await p.key('right');
      await p.key('ok');
      await p.until('the audio tracks', `$text('.choicelist h2') === 'Hang' && document.querySelectorAll('.choicelist button').length > 3 && !!document.activeElement.closest('.choicelist')`);
      await p.shot('audio');
      const before = await p.run(`$text('.on', document.querySelector('.choicelist'))`);
      await p.key(before.startsWith('Olasz') ? 'up' : 'down');
      const chosen = await p.run(`document.activeElement.textContent`);
      await p.key('ok');
      await p.until(`the audio to change from ${before} to ${chosen}`, `!document.querySelector('.choicelist') && [...document.querySelectorAll('.controls .value')].some((e) => e.textContent === ${JSON.stringify(chosen)})`);
      await p.until('focus back on the button', focus('.controls'));
      await p.key('right'); await p.key('right'); await p.key('ok');
      await p.until('the sleep timer', `$text('.choicelist h2') === 'Elalvás'`);
      await p.key('down'); await p.key('ok');
      await p.until('the time left', body('15 perc'));
      await p.shot('controls');
      await p.key('back'); await p.until('the buttons to go', `!document.querySelector('.controls')`);
      await p.key('0'); await p.until('channel 42 again', `$text('.banner .number') === '2'`);
    }
    await p.key('up');
    await p.until('the list at the current channel', row(b.simulator ? 3 : 2));
    await p.key('left'); await p.key('up'); await p.key('ok');
    await p.until('all channels', listed(59));
    // Chosen here: from now on the buttons and numbers go by all of them.
    await p.key('right'); await p.key('ok'); await p.until('the picture', `!document.querySelector('.menu')`);
    await p.key('4'); await p.key('2'); await p.until('the typed number', `$text('.typed') === '42'`); await p.until('the number to go', `!$text('.typed')`);
    if (!b.simulator) await p.until('channel 42 by its own number', `$text('.banner .number') === '42' && !document.querySelector('.banner .own')`);
    await p.key('up'); await p.until('the current channel', row(42));
    await p.until('the focused row to be in view', `(() => { const r = document.activeElement.getBoundingClientRect(); return r.top > innerHeight * .28 && r.bottom < innerHeight * .72; })()`);
    await p.key('left'); await p.key('left'); await p.until('the rail', focus('.rail'));
    await p.key('right'); await p.key('right'); await p.until('the row used last', row(42));
    await p.key('left'); await p.key('left'); await p.key('down'); await p.key('ok');
    await p.until('the guide', `document.querySelectorAll('.cell').length > 10 && !document.querySelector('.guide').innerText.includes('Betöltés')`);
    await p.until('the current channel and programme', `${focus('.cell.now')} && $text('.details .when').startsWith('Zene 4')`);
    await p.shot('guide');
    const title = `$text('.details .when')`, before = await p.run(title);
    await p.key('right'); await p.until('the next programme', `${title} !== ${JSON.stringify(before)} && ${focus('.cell')} && !${focus('.cell.now')}`);
    await p.key('left'); await p.until('the first one again', `${title} === ${JSON.stringify(before)}`);
    await p.key('down'); await p.until('the next channel', `${title}.startsWith('Tudomány 4') && ${focus('.cell')}`);
    await p.key('up');
    for (let i = 0; i < 12; i++) await p.key('left');
    await p.until('earlier programmes', `${focus('.cell:not(.blank)')} && ${title}.startsWith('Zene 4') && !document.querySelector('.nowline')`);
    await p.key('ok'); await p.until('the card', `!!document.querySelector('.card') && $text('.card .plot').includes('miről szól') && ${focus('.card')}`);
    await p.shot('card');
    await p.key('back'); await p.until('the guide below', `!document.querySelector('.card') && ${focus('.cell')}`);
    if (!b.simulator) {
      await p.key('ok'); await p.until('the card again', `document.activeElement.textContent === 'Megnézem'`);
      await p.key('ok'); await p.until('the programme from its beginning', `!document.querySelector('.menu') && document.querySelector('video').currentTime > 0.3 && document.querySelector('video').currentTime < 20`);
      await p.key('ok'); await p.until('the time bar', `!!document.querySelector('.seek') && document.activeElement.textContent === 'Szünet'`);
      await p.key('ok'); await p.until('the pause', `document.querySelector('video').paused && document.activeElement.textContent === 'Lejátszás'`);
      await p.key('up'); await p.until('the time bar in focus', focus('.seek'));
      await p.key('right'); await p.key('right'); await p.key('right');
      await p.until('half a minute on', `Math.abs(document.querySelector('video').currentTime - 30) < 6`);
      await p.shot('timebar');
      await p.key('down'); await p.until('the button', `document.activeElement.textContent === 'Lejátszás'`);
      await p.key('ok'); await p.until('it to go on', `!document.querySelector('video').paused`);
      await p.key('right'); await p.key('ok');
      await p.until('the beginning', `document.querySelector('video').currentTime < 5`);
      await p.key('right'); await p.until('the way back', `document.activeElement.textContent === 'Élő'`);
      await p.key('ok'); await p.until('live again', `!document.querySelector('.seek')`);
      await p.key('back'); await p.key('up'); await p.until('the channel list', row(42));
    } else {
      await p.key('back'); await p.until('now', focus('.cell.now'));
      await p.key('back'); await p.until('the channel list', `!!document.querySelector('.row')`);
    }
    await p.key('left'); await p.key('left'); await p.key('down'); await p.key('down'); await p.key('ok');
    await p.until('a programme to go on with', body('Félbehagyott műsor'));
    await p.key('right'); await p.until('it in focus', `${focus('.row')} && ${body('1 perc van hátra')} && $text('.about h1') === 'Félbehagyott műsor'`);
    await p.key('left'); await p.key('down'); await p.key('down'); await p.key('down'); await p.key('ok');
    await p.until('settings', body('Megjelenés'));
    await p.key('right'); await p.until('the parts of the settings', `${focus('.categories')} && ${body('Narancs')}`);
    await p.key('right'); await p.until('a theme button', focus('.choices'));
    await p.shot('settings-dark-hu');
    await p.key('left'); await p.until('the parts again', focus('.categories')); await p.key('right'); await p.key('right'); await p.key('right');
    await p.key('ok'); await p.until('the light theme', `document.documentElement.dataset.theme === 'light'`);
    for (let i = 0; i < 3; i++) await p.key('down');
    await p.key('ok'); await p.until('English', body('Appearance'));
    await p.shot('settings-light-en');
    const cut = await p.run(`[...document.querySelectorAll('button,h1,h2,p')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent).join()`);
    if (cut) throw new Error('text does not fit: ' + cut);
    await p.key('back'); await p.until('the channels', `!!document.querySelector('.row')`);
    await p.shot('channels-light');
    await p.key('back'); await p.until('the picture', `!document.querySelector('.menu')`);
    await p.run(`location.reload()`);
    await p.until('the choices to be remembered', `!!document.body && document.documentElement.dataset.theme === 'light' && document.documentElement.lang === 'en'`);
    if (!b.simulator) await p.until('the last channel to start by itself', `$text('.banner .number') === '42'`);
    if (p.errors.length) throw new Error('errors: ' + p.errors.join('\n'));
  } catch (e) { await p.shot('FAILED').catch(() => undefined); throw e; } finally { await p.close(); }
}

/** Search, a reminder, the parental lock, the account's devices. */
async function extras(b) {
  const p = await open(b, 'en');
  const down = async (n) => { for (let i = 0; i < n; i++) await p.key('down'); };
  try {
    await p.until('59 channels', listed(59));
    await p.key('ok'); await p.until('the picture to move', `document.querySelector('video').currentTime > 0.3`);
    await p.key('up'); await p.until('the list', focus('.row'));
    await p.key('left'); await p.key('left'); await down(4); await p.key('ok');
    await p.until('the search', `!!document.querySelector('.field')`);
    await p.key('right'); await p.until('the field', `${focus('.field')} && document.activeElement.readOnly`);
    await p.key('ok'); await p.until('the field to take letters', `${focus('.field')} && !document.activeElement.readOnly`);
    await p.type('különkiadás'); await p.key('ok');
    await p.until('the results', `document.querySelectorAll('.found .row').length === 3 && ${focus('.row')} && document.activeElement.textContent.includes('Now')`);
    await p.shot('search');
    await p.key('up'); await p.until('the field again', focus('.field'));
    await p.key('down'); await p.key('down'); await p.key('ok');
    await p.until('the card', `${focus('.card')} && document.activeElement.textContent === 'Remind me'`);
    await p.key('ok'); await p.until('the reminder', `document.activeElement.textContent === 'Remove reminder' && JSON.parse(localStorage.getItem('reminders')).length === 1`);
    await p.key('back'); await p.until('it in the list', `${focus('.row')} && document.activeElement.textContent.includes('Reminder')`);
    // Settings: subtitles, the lock, devices.
    await p.key('left'); await p.key('down'); await p.key('ok');
    await p.until('the settings', body('Parental lock'));
    const part = (name, holds) => p.run(`[...document.querySelectorAll('.categories button')].find((x) => x.textContent === '${name}').click()`).then(() => p.until(name, body(holds)));
    await p.key('right'); await p.key('down'); await p.until('the second part', body('Subtitle size')); await p.key('right'); await p.key('right'); await p.key('right'); await p.key('ok');
    await p.until('large subtitles', `document.documentElement.dataset.subtitles === 'large'`);
    await p.shot('settings-playback');
    // The app's colour: a preset, and the viewer's own.
    const accent = `document.documentElement.style.getPropertyValue('--accent')`, pressed = (name) => p.run(`{ const b = [...document.querySelectorAll('.settings button')].find((x) => x.textContent === '${name}'); b.focus(); b.click(); }`);
    await part('Appearance', 'Orange'); await pressed('Blue'); await p.until('blue', `${accent} === '#3a6f9e'`); await pressed('Magenta'); await p.until('magenta', `${accent} === '#e20074' && getComputedStyle(document.activeElement).backgroundColor === 'rgb(226, 0, 116)'`);
    await p.shot('settings-magenta');
    await pressed('Black'); await p.until('black', `document.documentElement.dataset.theme === 'black'`);
    await pressed('Custom'); await p.until('the sliders', `document.querySelectorAll('.slider').length === 3`);
    await p.run(`document.querySelector('.slider').focus()`);
    const before = await p.run(accent);
    for (let i = 0; i < 24; i++) await p.key('right'); // past the end of the hues, and on from their beginning
    await p.until('another colour', `${focus('.slider')} && ${accent} !== '${before}' && localStorage.getItem('custom').split(',')[0] === '89'`);
    await p.shot('settings-custom');
    await pressed('Orange'); await pressed('Dark'); await p.until('the sliders to go', `!document.querySelector('.slider') && ${accent} === '#ff7a4d'`);
    await part('Parental lock', '12+');
    await p.run(`[...document.querySelectorAll('.choices button')].find((x) => x.textContent === '12+').focus()`);
    await p.key('ok'); await p.until('the PIN pad', focus('.pad'));
    for (const d of '9999') await p.key(d);
    await p.until('the refusal', body('Wrong PIN') + ` && localStorage.getItem('lockAge') !== '12'`);
    for (const d of '1234') await p.key(d);
    await p.until('the lock', `localStorage.getItem('lockAge') === '12' && !document.querySelector('.pin') && ${body('Programmes without a rating')}`);
    await p.shot('settings-lock');
    await part('Account', 'Telefon'); await p.shot('settings-account');
    await part('About', 'Unofficial'); await p.shot('settings-about');
    await p.run(`[...document.querySelectorAll('.settings button')].pop().focus()`);
    await p.key('ok'); await p.until('the check page', `${focus('.check')} && ${body('Widevine')} && !${body('…')} && ${body('Chrome/')}`);
    await p.shot('check'); await p.key('back'); await p.until('the settings again', `!document.querySelector('.check')`);
    const cut = await p.run(`[...document.querySelectorAll('button,h1,h2,p')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent).join()`);
    if (cut) throw new Error('text does not fit: ' + cut);
    // Both of a pair of channels, and then only the HD one again.
    const choose = (name) => p.run(`[...document.querySelectorAll('.settings .choices button')].find((x) => x.textContent === '${name}').click()`);
    const tab = (name) => p.run(`[...document.querySelectorAll('.rail button')].find((x) => x.textContent === '${name}').click()`);
    await part('Channels', 'HD only'); await choose('Both'); await tab('Channels'); await p.until('60 channels', listed(60));
    await tab('Settings'); await p.until('the settings once more', body('Appearance')); await choose('HD only');
    await tab('Channels'); await p.until('59 channels again', listed(59));
    await tab('Settings'); await p.until('the settings at last', body('Appearance'));
    // The picture in the corner is locked too, and asks once the menu is closed.
    await p.until('the picture to stop', `document.querySelector('video').readyState === 0`);
    await p.key('back'); await p.key('back');
    await p.until('the PIN pad', `${focus('.pad')} && ${body('behind the parental lock')}`);
    await p.shot('pin');
    await p.key('back'); await p.until('the hint', body('Press OK to enter the PIN'));
    await p.key('ok'); await p.until('the pad again', focus('.pad'));
    // With the pad's own buttons: 1, 2, 3, 4.
    await p.key('ok'); await p.key('right'); await p.key('ok'); await p.key('right'); await p.key('ok');
    await p.key('left'); await p.key('left'); await p.key('down'); await p.key('ok');
    await p.until('the picture', `!document.querySelector('.pin') && document.querySelector('video').currentTime > 0.3`);
    await p.key('channelUp'); await p.until('the next channel to be locked', focus('.pad'));
    await p.key('back');
    // It survives a restart, and a reminder comes up by itself.
    await p.run(`localStorage.setItem('reminders', JSON.stringify([{ channel: '9', start: Date.now() - 1000, end: Date.now() + 600000, title: 'Starting show' }]))`);
    await p.run(`localStorage.setItem('lockAge', '16')`);
    await p.run(`location.reload()`);
    await p.until('the reminder', `!!document.body && ${body('Starting show')} && !!document.activeElement.closest('.dialog')`);
    await p.shot('reminder');
    await wait(1100); await p.key('ok');
    await p.until('its channel', `$text('.banner .number') === '9' && document.querySelector('video').currentTime > 0.3 && localStorage.getItem('reminders') === '[]' && document.documentElement.dataset.subtitles === 'large'`);
    if (p.errors.length) throw new Error('errors: ' + p.errors.join('\n'));
  } catch (e) { await p.shot('FAILED-extras').catch(() => undefined); throw e; } finally { await p.close(); }
}

/** What is kept on the TV: hidden channels, followed series; and skipping advertising. */
async function own(b) {
  const p = await open(b, 'en');
  const press = (selector, name) => p.run(`[...document.querySelectorAll('${selector}')].find((x) => x.textContent.startsWith('${name}')).click()`);
  const at = `document.querySelector('video').currentTime`;
  try {
    await p.until('59 channels', listed(59));
    await p.key('down'); await p.until('the second channel', row(2));
    await p.key('right'); await p.until('the favourite button', `/avourite/.test(document.activeElement.textContent)`);
    await p.until('all three buttons', `document.querySelectorAll('.actions button').length === 3`);
    await p.key('right'); await p.until('the series', `document.activeElement.textContent === 'Follow series'`);
    await p.key('ok'); await p.until('it to be followed', `document.activeElement.textContent === 'Stop following' && JSON.parse(localStorage.getItem('series')).length === 1`);
    await p.shot('channel-buttons');
    await p.key('down'); await p.until('the hide button', `document.activeElement.textContent === 'Hide'`);
    await p.key('ok'); await p.until('the next channel instead', `${listed(58)} && ${row(3)} && ${body('Hidden')} && $text('.about h2') === 'Sport'`);
    // Not by the number of places, nor in the search, but by its own number.
    await p.key('up'); await p.until('the first channel', row(1)); await p.key('ok');
    await p.until('the picture to move', `${at} > 0.3`);
    await p.key('channelUp'); await p.until('the third channel', `$text('.banner .number') === '3'`);
    await p.key('2'); await p.until('the hidden one', `$text('.banner .number') === '2'`);
    await p.key('channelUp'); await p.until('the one after it', `$text('.banner .number') === '3'`);
    await p.key('up'); await p.until('the list', focus('.row'));
    await press('.categories button', 'Hidden'); await p.until('only the hidden one', listed(1));
    await p.shot('hidden');
    await press('.actions button', 'Show again'); await p.until('all channels', `${listed(59)} && !${body('Hidden')} && ${focus('.row')}`);
    // Round and round in a category: every third channel up to 54.
    const number = (n) => `$text('.banner .number') === '${n}'`;
    await press('.categories button', 'Hírek'); await p.until('the category', `!!document.querySelector('.row[data-id="6"]') && !document.querySelector('.row[data-id="4"]')`);
    await p.run(`document.querySelector('.row[data-id="3"]').click()`); await p.until('the picture', `!document.querySelector('.menu')`);
    await p.key('channelDown'); await p.until('its last channel', number(54));
    await p.key('channelUp'); await p.until('its first channel', number(3));
    await p.key('channelUp'); await p.until('its second channel', number(6));
    await p.key('9'); await p.until('one in it by number', number(9));
    await p.key('channelUp'); await p.until('the category still', number(12));
    await p.key('4'); await p.until('one outside it', number(4));
    await p.key('channelUp'); await p.until('all channels from there', number(5));
    await p.key('up'); await p.until('the list of all', `${listed(59)} && $text('.categories .on') === 'All'`);
    // Starting among the favourites, with a channel that is not one of them.
    await press('.rail button', 'Settings'); await press('.categories button', 'Channels'); await p.until('the starting category', body('Starting category'));
    await p.shot('settings-channels');
    await press('.settings button', 'Favourites'); await p.until('it to be kept', `localStorage.getItem('startIn') === 'favourites'`);
    await p.run(`location.reload()`); await p.until('the last channel', `!!document.body && ${number(5)} && ${at} > 0.3`);
    await p.key('channelUp'); await p.until('the first favourite', `$text('.banner .number.own') === '1' && $text('.banner .name') === 'Hírek'`);
    await p.key('2'); await p.until('the star while typing', `!!document.querySelector('.typed .star')`); await p.shot('own-number');
    await p.until('the second favourite', `$text('.banner .number.own') === '2'`);
    await p.key('5'); await p.key('3'); await p.until('a channel that is not a favourite', `${number(53)} && !document.querySelector('.banner .own')`);
    await p.key('channelUp'); await p.until('all channels again', number(54));
    await p.key('up'); await p.until('the menu', `!!document.querySelector('.rail')`);
    // The series.
    await press('.rail button', 'Series'); await p.until('its episodes', `document.querySelectorAll('.list .row').length > 5 && $text('.about .plot').includes('miről szól')`);
    await p.key('right'); await p.until('one in focus', focus('.categories, .row'));
    await p.shot('series');
    await p.run(`document.querySelector('.list .row').click()`); await p.until('the card', `${focus('.card')} && [...document.querySelectorAll('.card button')].some((x) => x.textContent === 'Stop following')`);
    await p.key('back'); await p.until('the list again', `!document.querySelector('.card')`);
    await press('.actions button', 'Stop following'); await p.until('none', `${body('You follow no series yet')} && localStorage.getItem('series') === '[]'`);
    // Advertising. The test stream has none and is a minute long, so the answer is made up.
    await p.run(`window.$real = window.fetch; window.fetch = function (url, o) {
      if (String(url).indexOf('/api/breaks') < 0) return $real.call(window, url, o);
      const start = Number(/start=(\\d+)/.exec(url)[1]);
      return Promise.resolve(new Response(JSON.stringify({ breaks: [{ from: start + 4000, to: start + 30000 }], done: true })));
    }`);
    const replay = async () => {
      await press('.rail button', 'Guide'); await p.until('the guide', `document.querySelectorAll('.cell').length > 10 && !document.querySelector('.guide').innerText.includes('Loading')`);
      await press('.days button', 'Day before'); await p.until('yesterday', body('Yesterday') + ` && !document.querySelector('.guide').innerText.includes('Loading')`);
      await p.until('its programmes', `!document.querySelector('.cell.now') && !!document.querySelector('.cell.past')`);
      await p.run(`[...document.querySelectorAll('.cell:not(.past):not(.blank)')].find((e) => e.offsetWidth > 60).classList.add('mine')`);
      await p.click('.cell.mine');
      await p.until('the card', `!!document.querySelector('.card')`);
      await p.run(`[...document.querySelectorAll('.card button')].find((x) => /^(Watch|From the start)$/.test(x.textContent)).click()`);
      await p.until('the programme', `!document.querySelector('.menu') && ${at} > 0.3 && ${at} < 20`);
    };
    await replay();
    await p.until('the offer to skip', `!!document.querySelector('.skip')`);
    await p.shot('skip');
    await p.key('ok'); await p.until('the end of the break', `${at} >= 29 && !document.querySelector('.skip')`);
    await p.key('ok'); await p.until('the break on the time bar', `!!document.querySelector('.seek .ad') && ${focus('.controls')}`);
    await p.shot('skip-timebar');
    await p.key('back'); await p.run(`localStorage.setItem('ads', 'auto')`);
    await p.key('up'); await p.until('the menu', `!!document.querySelector('.rail')`);
    await press('.rail button', 'Settings'); await press('.categories button', 'Playback'); await p.until('the settings', body('Ads in catch-up')); await press('.settings button', 'Skip by itself');
    await replay();
    await p.until('it to skip by itself', `${at} >= 29 && ${body('Ads skipped')}`);
    if (p.errors.length) throw new Error('errors: ' + p.errors.join('\n'));
  } catch (e) { await p.shot('FAILED-own').catch(() => undefined); throw e; } finally { await p.close(); }
}

/** Everything with the pointer, without a single key. */
async function pointer(b) {
  const p = await open(b, 'en');
  const video = `document.querySelector('video')`;
  try {
    await p.until('59 channels', listed(59));
    await p.wheel(700, 500, 3000); await p.until('the list to scroll', `!!document.querySelector('.row[data-id="30"]')`);
    await p.wheel(700, 500, -9000); await p.until('the beginning', `!!document.querySelector('.row[data-id="3"]') && document.querySelector('.list').scrollTop === 0`);
    await p.click('.row[data-id="3"]'); await p.until('the picture', `!document.querySelector('.menu') && ${video}.currentTime > 0.3`);
    await p.click('video'); await p.until('the buttons', `!!document.querySelector('.controls')`);
    await p.click('.buttons button', 'Pause'); await p.until('the pause', `${video}.paused`);
    await p.click('.buttons button', 'Play'); await p.until('it to go on', `!${video}.paused`);
    await p.click('.buttons button', 'Sleep'); await p.until('the choices', `!!document.querySelector('.choicelist')`);
    await p.click('.choicelist button', '30'); await p.until('the time left', body('30 min'));
    await p.click('.buttons button', 'Channels'); await p.until('the list', `!!document.querySelector('.row')`);
    await p.click('.categories button', 'Favourites'); await p.until('fewer channels', `document.querySelector('.rows') === null || document.querySelector('.rows').offsetHeight < 59 * 112`);
    await p.click('.categories button', 'All'); await p.until('59 channels', listed(59));
    await p.click('.rail button', 'Guide'); await p.until('the guide', `document.querySelectorAll('.cell').length > 10 && !document.querySelector('.guide').innerText.includes('Loading')`);
    await p.click('.days button', 'Day before'); await p.until('yesterday', body('Yesterday') + ` && !document.querySelector('.guide').innerText.includes('Loading')`);
    await p.run(`window.$cell = [...document.querySelectorAll('.cell:not(.past):not(.blank)')].find((e) => e.offsetWidth > 60); $cell.classList.add('mine')`);
    await p.click('.cell.mine'); await p.until('the card', `!!document.querySelector('.card')`);
    await p.click('.card button', 'Watch'); await p.until('the programme from its beginning', `!document.querySelector('.menu') && ${video}.currentTime > 0.3 && ${video}.currentTime < 20`);
    await p.click('video'); await p.until('the time bar', `!!document.querySelector('.seek')`);
    await p.click('.seek .line', '', .01); await p.until('the place that was clicked', `!!document.querySelector('.seek') && ${video}.currentTime > 10`);
    await p.click('.buttons button', 'Live'); await p.until('live again', `${video}.currentTime > 0.3`);
    await p.click('video'); await p.until('the buttons to go or come', 'true');
    if (!await p.run(`!!document.querySelector('.controls')`)) await p.click('video');
    await p.until('the buttons', `!!document.querySelector('.controls')`);
    await p.click('.buttons button', 'Channels'); await p.until('the menu', `!!document.querySelector('.rail')`);
    await p.click('.rail button', 'Continue'); await p.until('the unfinished programme', body('Félbehagyott'));
    await p.click('.rail button', 'Search'); await p.until('the field', `!!document.querySelector('.field')`);
    await p.click('.field'); await p.until('the field to take letters', `${focus('.field')} && !document.activeElement.readOnly`);
    await p.type('különkiadás'); await p.until('the results', `document.querySelectorAll('.found .row').length === 3`);
    // The pointer passing over the results leaves the TV's keyboard open; a click beside them closes it.
    const typing = `${focus('.field')} && !document.activeElement.readOnly`, over = (y) => p.hover(700, y);
    for (const y of [250, 300, 420, 360]) await over(y);
    if (!await p.run(`document.elementFromPoint(700, 360).closest('.found .row') && ${typing}`)) throw new Error('the pointer took the focus from the field');
    await p.click('.found .list'); await p.until('the field to be left', `!(${typing})`);
    await over(300); await p.until('the pointer to choose again', focus('.found .row'));
    await p.click('.found .row', 'Tomorrow'); await p.until('the card', `!!document.querySelector('.card')`);
    await p.click('.card button', 'Close'); await p.until('it to close', `!document.querySelector('.card')`);
    await p.click('.rail button', 'Settings'); await p.until('the settings', body('Appearance'));
    await p.click('.choices button', 'Light'); await p.until('the light theme', `document.documentElement.dataset.theme === 'light'`);
    await p.click('.choices button', 'Custom'); await p.until('the sliders', `!!document.querySelector('.slider')`);
    await p.click('.slider .track'); await p.until('the middle of the hues', `Math.abs(Number(localStorage.getItem('custom').split(',')[0]) - 180) < 8`);
    await p.wheel(800, 600, 5000); await p.until('the end of the settings', `document.querySelector('.settings').scrollTop > 20`);
    await p.click('.categories button', 'About'); await p.until('the last part', body('Unofficial')); await p.click('.settings button', 'Check page'); await p.until('the check page', `!!document.querySelector('.check')`);
    await p.click('.check button', 'Close'); await p.until('it to close', `!document.querySelector('.check')`);
    await p.click('video'); await p.until('the picture', `!document.querySelector('.menu')`);
    // A menu that is left alone gives way to the picture, before the TV's screen saver covers it.
    await p.click('video'); await p.click('.buttons button', 'Channels'); await p.until('the menu again', `!!document.querySelector('.menu')`);
    await p.run(`{ const now = Date.now; Date.now = () => now.call(Date) + 80000; }`); await new Promise((ok) => setTimeout(ok, 5500));
    if (!await p.run(`!!document.querySelector('.menu')`)) throw new Error('the menu closed too early');
    await p.run(`{ const now = Date.now; Date.now = () => now.call(Date) + 10000; }`);
    await p.until('the whole picture', `!document.querySelector('.menu') && !document.querySelector('video.corner') && !${video}.paused`);
    if (p.errors.length) throw new Error('errors: ' + p.errors.join('\n'));
  } catch (e) { await p.shot('FAILED-pointer').catch(() => undefined); throw e; } finally { await p.close(); }
}

/** Three favourites, put in another order by dragging, and by a click on the handle and another at the new place. */
async function dragging(b) {
  const p = await open(b, 'en');
  try {
    await p.until('59 channels', listed(59));
    const order = `JSON.stringify([...document.querySelectorAll('.row')].sort((x, y) => x.getBoundingClientRect().top - y.getBoundingClientRect().top).map((x) => x.dataset.id + ':' + x.querySelector('.number').textContent))`;
    const is = (...ids) => `!document.querySelector('.moving') && ${order} === '${JSON.stringify(ids.map((id, i) => `${id}:${i + 1}`))}'`;
    const at = (id, along = .4) => p.run(`(() => { const r = document.querySelector('.row[data-id="${id}"]').getBoundingClientRect(); return [r.left + r.width * ${along}, r.top + r.height / 2]; })()`);
    await p.click('.row[data-id="5"] .name'); await p.until('the picture', `!document.querySelector('.menu')`);
    await p.click('video'); await p.click('.buttons button', 'Channels'); await p.until('the list', `!!document.querySelector('.row[data-id="5"]:focus')`);
    await p.click('.actions button', 'avourite'); await p.until('the star', `!!document.querySelector('.row[data-id="5"] .star')`);
    await p.click('.categories button', 'Favourites'); await p.until('three favourites', is(2, 42, 5));
    let held = await p.drag(await at(5), await at(2));
    await p.until('it to hover', `!!document.querySelector('.row.up.held[data-id="5"]') && getComputedStyle(document.querySelector('.row.up')).transform !== 'none' && $text('.row.up .number') === '1' && $text('.row[data-id="2"] .number') === '2'`);
    await wait(250); await p.shot('dragging'); await held.drop();
    await p.until('it to be the first', is(5, 2, 42)); await p.until('the menu to stay', `!!document.querySelector('.menu')`);
    await p.click('.row[data-id="5"] .handle'); await p.until('it to be carried', `!!document.querySelector('.row.up[data-id="5"]')`);
    const last = await at(42); await p.hover(last[0], last[1] - 20); await p.hover(last[0], last[1] + 10); await p.until('it to be under the pointer', `$text('.row.up .number') === '3'`);
    await wait(250); await p.click('.row.up'); await p.until('it to be the last', is(2, 42, 5));
    // Back gives it up, also half-way.
    held = await p.drag(await at(42), await at(2)); await p.until('it to hover again', `$text('.row.up .number') === '1'`);
    await p.key('back'); await p.until('the old order', is(2, 42, 5)); await held.drop();
    // An unsteady hand still opens the channel.
    const from = await at(2); held = await p.drag(from, [from[0], from[1] + 40]); await held.drop();
    await p.until('the channel', `!document.querySelector('.menu') && $text('.banner .number.own') === '1'`);
    await p.click('video'); await p.click('.buttons button', 'Channels'); await p.until('the favourites', `!!document.querySelector('.row')`);
    if (p.errors.length) throw new Error('errors: ' + p.errors.join('\n'));
  } catch (e) { await p.shot('FAILED-dragging').catch(() => undefined); throw e; } finally { await p.close(); }
}

/** Telekom goes away while a channel starts, and comes back. */
async function recover(b, tell, gathered, last) {
  const p = await open(b, 'en');
  try {
    await p.until('59 channels', listed(59));
    await p.key('ok');
    await p.until('the picture to move', `document.querySelector('video').currentTime > 0.3`);
    await gathered();
    tell('down');
    await p.key('channelUp');
    await p.until('the explanation', body('Telekom cannot be reached') + ' && ' + body('Trying again'));
    await p.shot('trouble');
    await gathered();
    tell('up');
    await p.until('the picture to come back', `!document.querySelector('.notice') && document.querySelector('video').currentTime > 0.3`, 20000);
    // Logging out: one browser does it for all, because they share the login.
    await gathered();
    if (last) {
      await p.key('up'); await p.until('the list', focus('.row'));
      await p.key('left'); await p.key('left'); for (let i = 0; i < 5; i++) await p.key('down');
      await p.key('ok'); await p.until('the settings', body('Parental lock')); await p.run(`[...document.querySelectorAll('.categories button')].find((x) => x.textContent === 'Account').click()`); await p.until('the devices', body('Telefon'));
      await p.run(`[...document.querySelectorAll('.settings button')].find((x) => x.textContent.includes('Telefon')).focus()`);
      await p.key('ok'); await p.until('the question', `${focus('.dialog')} && document.activeElement.textContent === 'Cancel'`);
      await p.key('left'); await p.key('ok'); await p.until('the device to go', `!document.querySelector('.dialog') && !${body('Telefon')}`);
      await p.run(`[...document.querySelectorAll('.settings button')].find((x) => x.textContent === 'Log out').focus()`);
      await p.key('ok'); await p.until('the question', focus('.dialog'));
      await p.key('left'); await p.key('ok');
      await p.until('the login code', `/^\\d{6}$/.test($text('.code')) && !document.querySelector('.menu') && document.querySelector('video').readyState === 0`);
    }
    if (p.errors.length) throw new Error('errors: ' + p.errors.join('\n'));
  } catch (e) { await p.shot('FAILED-recover').catch(() => undefined); throw e; } finally { await p.close(); }
}

async function login(b) {
  const p = await open(b, b.chromium === 87 ? 'hu' : 'en');
  try {
    await p.until('the login code', `/^\\d{6}$/.test($text('.code'))`);
    await p.run(`localStorage.setItem('language', 'hu')`);
    await p.shot('login');
    await p.key('ok'); await p.until('the check page', focus('.check')); await p.key('back'); await p.until('the button', focus('.login'));
    if (p.errors.length) throw new Error('errors: ' + p.errors.join('\n'));
  } catch (e) { await p.shot('FAILED-login').catch(() => undefined); throw e; } finally { await p.close(); }
}

let phase = 0;
async function withService(args, job) {
  const s = spawn(process.execPath, [join(root, 'dist/test/fake.cjs'), ...args], { stdio: ['pipe', 'pipe', 'inherit'] });
  let out = '';
  const log = `service-${++phase}.log`;
  s.stdout.on('data', (d) => { out += d; });
  for (let i = 0; i < 50 && !out.includes(' on, node'); i++) await wait(100);
  if (s.exitCode !== null) throw new Error('the service did not start; is another one running?\n' + out);
  try { return await job((line) => s.stdin.write(line + '\n')); } finally { s.kill(); writeFileSync(join(root, 'dist', log), out); }
}

const only = process.argv.slice(2).map(Number).filter(Boolean);
const chosen = process.argv.includes('--simulator') ? [{ tv: 'webOS 26 Simulator', chromium: 'simulator', simulator: true }] : BROWSERS.filter((b) => !only.length || only.includes(b.chromium));
const part = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7), wanted = (name) => !part || part === name;
let failed = false;
const one = async (b, name, job) => {
  try { await job(b); console.log(`ok      ${b.tv} (Chromium ${b.chromium}) ${name}`); } catch (e) { failed = true; console.log(`FAILED  ${b.tv} (Chromium ${b.chromium}) ${name}: ${e.stack}`); }
};
const all = (name, job) => Promise.all(chosen.map((b) => one(b, name, job)));
// Together: they share one service, but each plays by itself.
// Playing the test stream crashes LG's Simulator (1.5.0), which has no DRM for real channels either: there every channel is refused.
const simulator = process.argv.includes('--simulator');
if (wanted('watching')) await withService(simulator ? ['--no-stream'] : [], () => all(simulator ? 'menus' : 'watching', watch));
if (!simulator) {
  if (wanted('pointer')) await withService([], () => all('pointer', pointer));
  if (wanted('own')) await withService([], () => all('hiding, series, ads', own));
  if (wanted('extras')) await withService(['--pin'], () => all('extras', extras));
  // One at a time: each changes the account's favourites.
  if (wanted('dragging')) for (const b of chosen) await withService([], () => one(b, 'dragging', dragging));
  // All browsers share the service, so they wait for each other before it goes away and before it comes back.
  if (wanted('recovery')) await withService([], (tell) => {
    let waiting = [], left = chosen.length;
    const check = () => { if (waiting.length >= left) { waiting.forEach((ok) => ok()); waiting = []; } };
    const gathered = () => new Promise((ok) => { waiting.push(ok); check(); });
    return all('recovery', (b) => recover(b, tell, gathered, b === chosen[0]).finally(() => { left--; check(); }));
  });
}
if (wanted('login')) await withService(['--login'], () => all('login', login));
process.exit(failed ? 1 : 0);
