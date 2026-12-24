// Measures on the rooted TV how fast the channel list and the guide open, and how fast they answer to the remote:
//   node scripts/smooth.js
import { execFileSync } from 'node:child_process';

const code = `(async () => {
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), press = (keyCode) => { const e = new Event('keydown', { bubbles: true }); e.keyCode = keyCode; document.dispatchEvent(e); };
  const drawn = () => new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
  const out = [], middle = (all) => { all.sort((a, b) => a - b); return 'median ' + all[all.length >> 1].toFixed(0) + ' ms, worst ' + all[all.length - 1].toFixed(0) + ' ms'; };
  const closed = async () => { for (let i = 0; i < 4 && document.querySelector('.menu'); i++) { press(461); await wait(400); } await wait(500); };
  // Opens it several times: one time alone says little.
  const time = async (what, before, job, ready) => {
    const all = [];
    for (let i = 0; i < 6; i++) {
      await before();
      const began = performance.now();
      job();
      do await drawn(); while (!ready() && performance.now() - began < 9000);
      all.push(performance.now() - began);
    }
    out.push(what + ': ' + middle(all));
  };
  const hold = async (what, key) => {
    const all = [];
    for (let i = 0; i < 20; i++) { const began = performance.now(); press(key); await drawn(); all.push(performance.now() - began); await wait(100); }
    out.push(what + ': ' + middle(all));
  };
  await time('channel list opens', closed, () => press(38), () => document.querySelector('.row'));
  await wait(800);
  await hold('down in the list', 40);
  await time('guide opens', async () => { await closed(); press(38); await wait(600); }, () => document.querySelectorAll('.rail button')[1].click(), () => document.querySelectorAll('.cell .when').length > 7);
  await wait(1500);
  await hold('down in the guide', 40);
  await hold('right in the guide', 39);
  await hold('left in the guide', 37);
  return out.join('\\n');
})()`;
console.log(execFileSync(process.execPath, [new URL('shot.js', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), 'dist/shots/smooth.png', '--eval', code]).toString().trim());
