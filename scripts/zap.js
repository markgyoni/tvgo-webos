// Changes the channel fast on a rooted TV and looks at what is left behind: node scripts/zap.js [changes]
// Every tenth change is waited for; the others come before the picture does.
const changes = Number(process.argv[2] || 100), tv = process.env.TV || '192.168.1.84';
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const page = (await (await fetch(`http://${tv}:9998/json`, { signal: AbortSignal.timeout(5000) })).json()).find((x) => /dev\.markgyoni\.tvgo/.test(x.url));
if (!page) throw new Error('the app is not open');
const ws = new WebSocket(`ws://${tv}:9998/devtools/page/${page.id}`);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('no connection')); });
let id = 0;
const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pending.has(d.id)) { pending.get(d.id)(d.result); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise((ok) => { pending.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
const run = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
const press = (code) => run(`(() => { const e = new Event('keydown', { bubbles: true }); e.keyCode = ${code}; document.dispatchEvent(e); })()`);
const memory = async () => { await send('HeapProfiler.collectGarbage'); return run(`[performance.memory.usedJSHeapSize / 1e6, document.querySelectorAll('*').length]`); };
const playing = async () => {
  const began = Date.now();
  while (Date.now() - began < 20000) {
    // The channel's name comes with its picture size once it plays.
    if (await run(`(() => { const v = document.querySelector('video'), p = document.querySelector('.banner .picture'); return !!p && /×/.test(p.textContent) && v.currentTime > 0 && !v.paused; })()`)) return Date.now() - began;
    if (await run(`!!document.querySelector('.notice')`)) return -1;
    await wait(100);
  }
  return -1;
};
const start = await memory(), times = [];
let failed = 0;
for (let i = 1; i <= changes; i++) {
  await press(33);
  if (i % 10) { await wait(250); continue; }
  const ms = await playing();
  if (ms < 0) { failed++; console.log(`change ${i}: ${await run(`document.body.innerText.replace(/\\n+/g, ' | ')`)}`); } else times.push(ms);
}
await wait(2000);
const end = await memory();
times.sort((a, b) => a - b);
console.log(`${changes} changes, ${times.length} waited for: picture after ${times[0]} to ${times[times.length - 1]} ms, middle ${times[times.length >> 1]} ms; ${failed} failed`);
console.log(`app memory ${start[0].toFixed(1)} -> ${end[0].toFixed(1)} MB, elements ${start[1]} -> ${end[1]}`);
process.exit(failed ? 1 : 0);
