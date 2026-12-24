// Watches the app play on a rooted TV and reports every interruption and lag: node scripts/soak.js [minutes]
// Ends early when the TV has been off, or the app closed, for five minutes.
import { execFile } from 'node:child_process';
import { homedir } from 'node:os';

const minutes = Number(process.argv[2] || 120), tv = process.env.TV || '192.168.1.84', key = process.env.KEY || `${homedir()}/.ssh/lgtv.key`;
const EVERY = 5000, GONE = 5 * 60000, REPORT = 10 * 60000;
const begun = Date.now(), end = begun + minutes * 60000, stamp = () => new Date().toTimeString().slice(0, 8);
const say = (...text) => console.log(stamp(), ...text);
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
// The page itself notes how long it was ever busy and how often the picture had to wait for data.
const LOOK = `(() => { const v = document.querySelector('video'), q = v.getVideoPlaybackQuality(), n = document.querySelector('.notice');
  let s = window.soak;
  if (!s) { s = window.soak = { busy: 0, waits: 0, last: performance.now() };
    setInterval(() => { const t = performance.now(); s.busy = Math.max(s.busy, t - s.last - 100); s.last = t; }, 100);
    v.addEventListener('waiting', () => { s.waits++; }); }
  const b = v.buffered, out = { time: v.currentTime, frames: q.totalVideoFrames, dropped: q.droppedVideoFrames, heap: performance.memory ? performance.memory.usedJSHeapSize / 1e6 : 0,
    hidden: document.hidden, paused: v.paused, notice: n ? n.innerText : '', height: v.videoHeight, ahead: b.length ? b.end(b.length - 1) - v.currentTime : 0, busy: s.busy, waits: s.waits, src: v.currentSrc || (v.querySelector('source') || {}).src || '' };
  s.busy = 0; s.waits = 0; return out; })()`;

async function look() {
  const page = (await (await fetch(`http://${tv}:9998/json`, { signal: AbortSignal.timeout(5000) })).json()).find((x) => /dev\.markgyoni\.tvgo/.test(x.url));
  if (!page) throw new Error('the app is not open');
  const ws = new WebSocket(`ws://${tv}:9998/devtools/page/${page.id}`);
  try {
    return await Promise.race([wait(5000).then(() => { throw new Error('no answer'); }), new Promise((ok, no) => {
      ws.onerror = () => no(new Error('no connection'));
      ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: LOOK, returnByValue: true } }));
      ws.onmessage = (m) => { const value = JSON.parse(m.data).result?.result?.value; if (value) ok(value); else no(new Error('the page did not answer')); };
    })]);
  } finally { ws.close(); }
}
/** Free memory of the whole TV, in MB. */
const free = () => new Promise((ok) => execFile('ssh', ['-n', '-i', key, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', `root@${tv}`, 'grep MemAvailable /proc/meminfo'],
  { timeout: 10000 }, (e, out) => ok(e ? '?' : Math.round(Number(out.replace(/\D/g, '')) / 1024))));

let last = null, at = 0, still = 0, troubles = 0, lags = 0, checks = 0, firstHeap = 0, dropped = 0, waits = 0, least = Infinity, gone = 0, goneFor = '', reported = Date.now();
say(`watching for ${minutes} minutes, ${await free()} MB free on the TV`);
while (Date.now() < end) {
  try {
    const now = await look(), time = Date.now();
    if (gone) { say(`BACK after ${((time - gone) / 1000).toFixed(0)} s`); gone = 0; goneFor = ''; last = null; }
    checks++;
    firstHeap = firstHeap || now.heap;
    if (last && last.src !== now.src) { say(`the stream was opened again or changed, ${now.height}p`); last = null; }
    if (last) {
      const passed = (time - at) / 1000, moved = now.time - last.time, lost = Math.max(0, now.dropped - last.dropped);
      dropped += lost; waits += now.waits;
      if (now.hidden || now.notice || now.paused || moved < passed / 2) {
        troubles++; still += passed;
        say('TROUBLE', now.hidden ? 'in the background' : now.paused ? 'paused' : `moved ${moved.toFixed(1)} s in ${passed.toFixed(1)} s`, now.notice);
      } else if (lost > 5 || now.busy > 500 || now.waits || now.ahead < 2 || now.height !== last.height) {
        lags++;
        say(`LAG ${lost} frames dropped, busy ${now.busy.toFixed(0)} ms, waited ${now.waits}×, ${now.ahead.toFixed(1)} s ahead, ${now.height}p`);
      }
      if (!now.paused) least = Math.min(least, now.ahead);
    }
    if (time - reported > REPORT) { reported = time; say(`${Math.round((time - begun) / 60000)} min: ${troubles} troubles, ${lags} lags, ${dropped} frames dropped, ${now.ahead.toFixed(1)} s ahead (least ${least.toFixed(1)}), ${now.height}p, page ${now.heap.toFixed(0)} MB, TV ${await free()} MB free`); }
    last = now; at = time;
  } catch (e) {
    gone = gone || Date.now();
    if (goneFor !== e.message) say('GONE', goneFor = e.message);
    if (Date.now() - gone > GONE) { say('the TV is off or the app closed: ending'); break; }
  }
  await wait(EVERY);
}
const lasted = ((gone || Date.now()) - begun) / 60000;
say(`END ${lasted.toFixed(0)} minutes, ${checks} looks, ${troubles} with trouble (${still.toFixed(0)} s), ${lags} lags, ${waits} waits, ${dropped} frames dropped, least ${least.toFixed(1)} s ahead, page ${firstHeap.toFixed(0)} -> ${(last ? last.heap : 0).toFixed(0)} MB`);
process.exit(troubles || lasted < minutes - 1 ? 1 : 0);
