// Takes the README's pictures, into docs/: node scripts/pictures.js [name…]   (after pnpm build)
// The channels are made up (service/test/demo.ts), and stills from assets/demo stand in for the video.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BROWSERS } from './browser-versions.js';
import { open, root, wait, withService } from './driver.js';

const wanted = process.argv.slice(2), browser = BROWSERS[BROWSERS.length - 1];
const still = (name) => `url(data:image/jpeg;base64,${readFileSync(join(root, 'assets/demo', name + '.jpg')).toString('base64')})`;

async function start() {
  const p = await open(browser, 'en');
  // An address that is nobody's.
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    const real = window.fetch;
    window.fetch = (u, o) => real.call(window, u, o).then((r) => !/login-page|transfer$/.test(String(u)) || !r.ok ? r : r.json().then((d) => new Response(JSON.stringify(d.address ? { address: 'http://192.168.1.50:47913/', code: '482915', qr: 'http://192.168.1.50:47913/?c=482915' } : d))));` });
  await p.run('location.reload()');
  const press = async (...keys) => { for (const k of keys) { await p.key(k); await wait(120); } };
  return {
    ...p, press,
    /** Pushes the button with this text. */
    push: async (text, within = 'button') => { await p.until(text, `[...document.querySelectorAll(${JSON.stringify(within)})].some((x) => x.textContent.trim() === ${JSON.stringify(text)})`); await p.run(`{ const b = [...document.querySelectorAll(${JSON.stringify(within)})].find((x) => x.textContent.trim() === ${JSON.stringify(text)}); b.focus(); b.click(); }`); await wait(400); },
    see: async (name) => { await p.run(`{ let s = document.getElementById('still'); if (!s) { s = document.createElement('style'); s.id = 'still'; document.head.append(s); } s.textContent = 'video { object-fit: none; object-position: 9999px 0; background: center / cover ${still(name)} !important; }'; }`); },
    async take(name) {
      if (wanted.length && !wanted.includes(name)) return;
      await wait(900);
      writeFileSync(join(root, 'docs', name + '.jpg'), Buffer.from((await p.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 })).data, 'base64'));
      console.log('docs/' + name + '.jpg');
    },
  };
}
const row = (name) => `document.activeElement.textContent.includes(${JSON.stringify(name)})`;

await withService(['--demo', '--pin'], async () => {
  const p = await start();
  const tab = (name) => p.push(name, '.rail button');
  const part = (name) => p.push(name, '.categories button');
  const down = (n) => p.press(...Array(n).fill('down'));
  try {
    await p.until('the channels', `!!document.querySelector('.row')`);
    await p.see('llamas');
    await down(3); await p.until('Lantern', row('Lantern'));
    await p.press('ok'); await p.until('the picture', `document.querySelector('video').currentTime > 0.3`);
    await p.press('up'); await p.until('the list', row('Lantern'));
    await p.take('channels');

    await p.see('match');
    await p.press('down', 'ok'); await p.until('the banner', `$text('.banner .name') === 'Corner Kick' && $text('.banner .picture')`);
    await p.take('watching');

    await p.press('up'); await tab('Guide'); await p.until('the guide', `document.querySelectorAll('.cell').length > 15 && !document.querySelector('.guide').innerText.includes('Loading')`);
    await p.take('guide');
    await p.press('right', 'ok'); await p.until('the card', `!!document.querySelector('.card')`);
    await p.take('programme'); await p.press('back');

    await tab('Continue'); await p.until('what was begun', `document.querySelectorAll('.row').length > 3`);
    await p.press('right', 'right'); await p.take('continue');
    await p.run(`localStorage.setItem('series', JSON.stringify([{ id: '7-0', title: 'Sky Without Borders' }, { id: '1-0', title: 'The Lighthouse Keepers' }, { id: '9-0', title: 'Five Things in a Pan' }]))`);

    await tab('Search'); await p.press('right', 'ok'); await p.type('night'); await p.press('ok');
    await p.until('the results', `document.querySelectorAll('.found .row').length > 3`);
    await p.take('search');

    // Dragging a favourite, with the pointer.
    await tab('Channels'); await part('Favourites'); await p.until('the favourites', `document.querySelectorAll('.row .own').length === 8`);
    const grip = await p.run(`(() => { const r = [...document.querySelectorAll('.row')].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((x) => x.getBoundingClientRect()); return [[r[4].right - 48, r[4].top + 52], [r[1].right - 48, r[1].top + 70]]; })()`);
    const held = await p.drag(grip[0], grip[1]); await p.take('favourites'); await held.drop(); await p.press('back');

    await p.see('earth');
    await p.run(`location.reload()`); await wait(1500); await p.see('aurora');
    await p.until('the picture', `document.querySelector('video').currentTime > 0.3`);
    await p.press('up'); await tab('Series'); await p.until('the episodes', `document.querySelectorAll('.row').length > 2`);
    await p.press('right', 'right'); await p.take('series');

    // A recording, somewhere in the middle.
    await tab('Continue'); await p.until('what was begun', `document.querySelectorAll('.row').length > 3`);
    await p.run(`[...document.querySelectorAll('.row')].find((x) => /Orbit|Sky|Rover|Far/.test(x.textContent)).click()`);
    await p.until('the recording', `!document.querySelector('.menu') && document.querySelector('video').currentTime > 60`, 20000);
    await p.press('ok'); await p.until('the time bar', `!!document.querySelector('.seek')`); await p.take('recording'); await p.press('back');

    await p.see('earth');
    await p.press('up'); await tab('Settings'); await part('Appearance'); await p.push('Custom', '.choices button');
    await p.run(`document.querySelector('.slider').focus()`); await p.press(...Array(38).fill('right'));
    await p.take('colours');
    await p.push('Magenta', '.choices button'); await part('Account'); await p.push('Export or import'); await p.until('the code', `!!document.querySelector('.transfer .code')`); await p.take('export'); await p.press('back');
    await part('Appearance'); await p.push('Light', '.choices button'); await tab('Channels'); await part('All'); await p.see('llamas');
    await p.press('right'); await p.take('light');
    if (p.errors.length) throw new Error(p.errors.join('\n'));
  } catch (e) { await p.shot('FAILED-pictures').catch(() => undefined); throw e; } finally { await p.close(); }
});
await withService(['--demo', '--login'], async () => {
  const p = await start();
  try { await p.until('the code', `!!document.querySelector('.code')`); await p.press('up'); await p.take('login'); } finally { await p.close(); } // the key: without one the page has no focus to show
});
process.exit();
