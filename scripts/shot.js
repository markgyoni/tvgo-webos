// Presses keys in the app on a rooted TV, then saves a screenshot (video itself stays black):
//   node scripts/shot.js out.png [up|down|left|right|ok|back|channelUp|channelDown|0-9 …] [--eval "code"]
import { writeFileSync } from 'node:fs';

const KEYS = { ok: 13, back: 461, left: 37, up: 38, right: 39, down: 40, channelUp: 33, channelDown: 34 };
const [out, ...keys] = process.argv.slice(2), tv = process.env.TV || '192.168.1.84';
const code = keys.includes('--eval') ? keys.splice(keys.indexOf('--eval'), 2)[1] : null;
setTimeout(() => { console.log('no answer'); process.exit(1); }, 25000);

const page = (await (await fetch(`http://${tv}:9998/json`)).json()).find((x) => /dev\.markgyoni\.tvgo/.test(x.url));
if (!page) { console.log('the app is not open'); process.exit(1); }
const ws = new WebSocket(`ws://${tv}:9998/devtools/page/${page.id}`);
await new Promise((ok) => { ws.onopen = ok; });
let id = 0;
const waiting = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); };
const send = (method, params) => new Promise((ok, no) => {
  waiting.set(++id, (d) => (d.error ? no(new Error(d.error.message)) : ok(d.result)));
  ws.send(JSON.stringify({ id, method, params }));
});

for (const k of keys) {
  const windowsVirtualKeyCode = KEYS[k] ?? 48 + Number(k);
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode });
  await new Promise((ok) => setTimeout(ok, 150));
}
if (code) console.log((await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true })).result.value);
writeFileSync(out, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
process.exit();
