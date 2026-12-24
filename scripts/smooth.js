// Measures on the rooted TV how fast the channel list opens and how smoothly it scrolls:
//   node scripts/smooth.js
import { execFileSync } from 'node:child_process';

const code = `(async () => {
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), press = (keyCode) => { const e = new Event('keydown', { bubbles: true }); e.keyCode = keyCode; document.dispatchEvent(e); };
  if (document.querySelector('.menu')) { press(461); await wait(800); }
  const began = performance.now();
  press(38);
  await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
  const open = performance.now() - began, gaps = [];
  await wait(1000);
  let last = performance.now(), on = true;
  requestAnimationFrame(function frame(now) { gaps.push(now - last); last = now; if (on) requestAnimationFrame(frame); });
  for (let i = 0; i < 60; i++) { press(40); await wait(100); }
  on = false;
  gaps.sort((a, b) => a - b);
  const at = (part) => gaps[Math.floor((gaps.length - 1) * part)].toFixed(0) + ' ms';
  return 'opens in ' + open.toFixed(0) + ' ms; a frame takes ' + at(.5) + ' at the median, ' + at(.95) + ' at the 95th percentile, ' + at(1) + ' at worst';
})()`;
console.log(execFileSync(process.execPath, [new URL('shot.js', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), 'dist/shots/smooth.png', '--eval', code]).toString().trim());
