// Measures on the rooted TV where the time goes when the channel is changed:
//   node scripts/switch.js [changes] [first channel] [seconds on each channel] [--all]
// It presses channel up from the first channel on. --all prints every change.
const args = process.argv.slice(2).filter((a) => a !== '--all').map(Number), all = process.argv.includes('--all');
const [changes = 12, first = 5, stay = 3] = args, tv = process.env.TV || '192.168.1.84';
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const page = (await (await fetch(`http://${tv}:9998/json`, { signal: AbortSignal.timeout(5000) })).json()).find((x) => /dev\.markgyoni\.tvgo/.test(x.url));
if (!page) throw new Error('the app is not open');
const ws = new WebSocket(`ws://${tv}:9998/devtools/page/${page.id}`);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('no connection')); });
let id = 0;
const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pending.has(d.id)) { pending.get(d.id)(d.result); pending.delete(d.id); } };
const run = (expression) => new Promise((ok, no) => {
  pending.set(++id, (r) => (r.exceptionDetails ? no(new Error(r.exceptionDetails.exception?.description)) : ok(r.result.value)));
  ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
});
await run(`(() => {
  window.$press = (keyCode) => { const e = new Event('keydown', { bubbles: true }); e.keyCode = keyCode; document.dispatchEvent(e); };
  // From the key to a moving picture, and when each request on the way began and ended.
  window.$change = (keyCode) => new Promise((ok) => {
    const v = document.querySelector('video'), began = performance.now(), at = {};
    performance.clearResourceTimings();
    performance.setResourceTimingBufferSize(2000);
    const names = ['emptied', 'encrypted', 'loadedmetadata', 'canplay', 'playing'];
    const saw = (e) => { if (!(e.type in at)) at[e.type] = performance.now() - began; };
    names.forEach((n) => v.addEventListener(n, saw));
    $press(keyCode);
    // The old picture has to go first: its frames do not count.
    let gone = false;
    const look = () => {
      const now = performance.now() - began;
      if (v.readyState === 0) gone = true;
      if (gone && !v.paused && v.readyState > 2 && v.getVideoPlaybackQuality().totalVideoFrames > 2 && v.currentTime > 0) at.picture = now;
      if (!at.picture && now < 15000) return void setTimeout(look, 10);
      names.forEach((n) => v.removeEventListener(n, saw));
      const calls = performance.getEntriesByType('resource').map((r) => [r.name.replace(/\\?.*/, '').replace(/.*\\/p\\/https?\\/[^/]+/, '').replace('http://127.0.0.1:47810', ''), r.startTime - began, r.responseEnd - began]);
      ok({ at, calls, name: (document.querySelector('.banner .name') || {}).textContent, size: v.videoWidth + 'x' + v.videoHeight, paused: v.paused });
    };
    look();
  });
})()`);
for (const d of String(first)) await run(`$press(${48 + Number(d)})`);
await wait(7000);
const seen = [];
for (let i = 0; i < changes; i++) { seen.push(await run('$change(33)')); await wait(stay * 1000); }
ws.close();

const parts = {
  'channel opened (play)': (c) => c.calls.find((x) => x[0] === '/api/play')?.[2],
  'manifest here': (c) => c.calls.find((x) => /Manifest|\.mpd/.test(x[0]))?.[2],
  'licence asked for': (c) => c.calls.find((x) => x[0] === '/api/license')?.[1],
  'licence here': (c) => c.calls.filter((x) => x[0] === '/api/license').pop()?.[2],
  'first piece of media here': (c) => c.calls.find((x) => /\/p\//.test(x[0]) === false && /^\/(?!api)/.test(x[0]) && !/Manifest$/.test(x[0]))?.[2],
  'size known': (c) => c.at.loadedmetadata,
  'can play': (c) => c.at.canplay,
  'PICTURE MOVES': (c) => c.at.picture,
};
if (all) for (const c of seen) {
  console.log(`\n${c.name} ${c.size}  ${Object.entries(c.at).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')}`);
  c.calls.filter((x) => x[1] < (c.at.picture || 1e9)).forEach((x) => console.log(`  ${x[1].toFixed(0).padStart(5)} – ${x[2].toFixed(0).padStart(5)}  ${x[0].slice(-90)}`));
}
console.log(`\n${changes} changes from channel ${first}, ${stay} s on each; ms after the key: middle (fastest – slowest)`);
for (const [name, of] of Object.entries(parts)) {
  const v = seen.map(of).filter((x) => x !== undefined).sort((a, b) => a - b);
  console.log(`${name.padEnd(28)} ${v.length ? `${v[v.length >> 1].toFixed(0).padStart(5)}  (${v[0].toFixed(0)} – ${v[v.length - 1].toFixed(0)})` : '–'}${v.length < changes ? `  in ${v.length}` : ''}`);
}
const odd = seen.filter((c) => !c.at.picture);
if (odd.length) console.log('no picture: ' + odd.map((c) => c.name).join());
process.exit(0);
