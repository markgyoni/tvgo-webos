// Watches the app play on a rooted TV and reports every interruption: node scripts/soak.js [minutes]
const minutes = Number(process.argv[2] || 120), tv = process.env.TV || '192.168.1.84', EVERY = 5000;
const end = Date.now() + minutes * 60000, stamp = () => new Date().toISOString().slice(11, 19);
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const LOOK = `(() => { const v = document.querySelector('video'), q = v.getVideoPlaybackQuality(), n = document.querySelector('.notice');
  return [v.currentTime, q.totalVideoFrames, q.droppedVideoFrames, performance.memory ? performance.memory.usedJSHeapSize / 1e6 : 0, document.hidden, n ? n.innerText : '']; })()`;

async function look() {
  const page = (await (await fetch(`http://${tv}:9998/json`, { signal: AbortSignal.timeout(5000) })).json()).find((x) => /dev\.markgyoni\.tvgo/.test(x.url));
  if (!page) throw new Error('the app is not open');
  const ws = new WebSocket(`ws://${tv}:9998/devtools/page/${page.id}`);
  try {
    return await Promise.race([wait(5000).then(() => { throw new Error('no answer'); }), new Promise((ok, no) => {
      ws.onerror = () => no(new Error('no connection'));
      ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: LOOK, returnByValue: true } }));
      ws.onmessage = (m) => ok(JSON.parse(m.data).result.result.value);
    })]);
  } finally { ws.close(); }
}

let last = null, at = 0, still = 0, troubles = 0, checks = 0, firstHeap = 0, heap = 0, dropped = 0;
console.log(stamp(), `watching for ${minutes} minutes`);
while (Date.now() < end) {
  try {
    const now = await look(), time = Date.now();
    checks++;
    [, , dropped, heap] = now;
    firstHeap = firstHeap || heap;
    if (last && (now[4] || now[5] || now[0] - last[0] < (time - at) / 1000 / 2)) {
      troubles++;
      still += (time - at) / 1000;
      console.log(stamp(), now[4] ? 'in the background' : `moved ${(now[0] - last[0]).toFixed(1)} s in ${((time - at) / 1000).toFixed(1)} s`, now[5]);
    }
    if (checks % 180 === 0) console.log(stamp(), `fine so far: ${dropped} of ${now[1]} frames dropped, ${heap.toFixed(0)} MB`);
    last = now; at = time;
  } catch (e) { troubles++; console.log(stamp(), e.message); }
  await wait(EVERY);
}
console.log(stamp(), `${checks} looks, ${troubles} with trouble (${still.toFixed(0)} s), ${dropped} frames dropped, memory ${firstHeap.toFixed(0)} -> ${heap.toFixed(0)} MB`);
process.exit(troubles ? 1 : 0);
