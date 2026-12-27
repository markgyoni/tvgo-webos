// Opens the built app in the Chromium of every webOS version, against the stand-in for Telekom, and uses it with the remote's keys.
//   node scripts/browsers.js [chromium version…] [--only=watching|pointer|dragging|extras|own|recovery|settings|login]
//   node scripts/browsers.js --simulator             in LG's webOS 26 Simulator instead (see SIMULATOR)
// Screenshots go to dist/shots/.
import { BROWSERS } from './browser-versions.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { open, root, STUCK, wait, withService } from './driver.js';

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
      await p.key('ok'); await p.until('the buttons', `document.activeElement.getAttribute('aria-label') === 'Szünet'`);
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
      await p.until('the new sound to be there', `!document.querySelector('.arriving') && !document.querySelector('video').seeking`);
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
      await p.key('ok'); await p.until('the time bar', `!!document.querySelector('.seek') && document.activeElement.getAttribute('aria-label') === 'Szünet'`);
      await p.key('ok'); await p.until('the pause', `document.querySelector('video').paused && document.activeElement.getAttribute('aria-label') === 'Lejátszás'`);
      await p.key('up'); await p.until('the time bar in focus', focus('.seek'));
      await p.key('right'); await p.key('right'); await p.key('right');
      await p.until('half a minute on', `Math.abs(document.querySelector('video').currentTime - 30) < 6`);
      await p.shot('timebar');
      await p.key('down'); await p.until('the button', `document.activeElement.getAttribute('aria-label') === 'Lejátszás'`);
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
    // Subtitles that are pictures, as on RTL.
    const bar = `(() => { const e = document.querySelector('.captions [style*="background-image"]'); return e ? e.getBoundingClientRect().width : 0; })()`;
    await p.key('ok'); await p.until('the buttons', focus('.controls'));
    await p.click('.controls button', 'Subtitles'); await p.until('the subtitles', `!!document.querySelector('.choicelist')`);
    await p.click('.choicelist button', 'Hungarian'); await p.until('the wait for it', `$text('.arriving') === 'Loading subtitles…'`); await p.shot('arriving');
    await p.until('a subtitle over the whole picture', `${bar} === 1920 && localStorage.getItem('subtitles') === 'hu' && !document.querySelector('.arriving')`);
    await p.key('back'); await p.until('the buttons to go', `!document.querySelector('.controls')`); await p.shot('subtitles');
    await p.key('up'); await p.until('the list', focus('.row')); await p.until('it to fit the small picture', `Math.abs(${bar} - 580) < 1`);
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
    await p.key('right'); await p.key('down'); await p.until('the second part', body('Subtitle size')); await p.key('right'); await p.key('down'); await p.key('down'); await p.key('right'); await p.key('right'); await p.key('ok');
    await p.until('large subtitles', `document.documentElement.dataset.subtitles === 'large'`);
    // The language to go over to by itself: at once, and on the next channel. The size is chosen, so the languages are above it.
    const option = (title, name) => p.run(`{ const b = [...[...document.querySelectorAll('.settings section')].find((x) => x.querySelector('h2').textContent === '${title}').querySelectorAll('button')].find((x) => x.textContent === '${name}'); b.focus(); b.click(); }`);
    const playing = (kind, name) => `[...document.querySelectorAll('.controls button')].some((x) => x.textContent.startsWith('${kind}${name}'))`;
    await p.shot('settings-playback');
    await option('Audio language', 'Hungarian'); await option('Subtitle language', 'English');
    await p.click('video'); await p.until('the picture again', `!document.querySelector('.menu')`); await p.key('ok');
    await p.until('English subtitles by themselves', playing('Subtitles', 'English'));
    await p.click('.controls button', 'Audio'); await p.click('.choicelist button', 'French'); await p.until('French', playing('Audio', 'French'));
    await p.key('back'); await p.key('up'); await p.until('the menu', `!!document.querySelector('.menu')`); await p.click('.rail button', 'Settings'); await p.click('.categories button', 'Playback');
    await p.until('the languages', body('Audio language'));
    await option('Audio language', 'English'); await p.until('the setting', `localStorage.getItem('audioWish') === 'en'`);
    await p.click('video'); await p.until('the picture again', `!document.querySelector('.menu')`); await p.key('ok');
    await p.until('English instead of what was chosen before', playing('Audio', 'English'));
    await p.key('back'); await p.key('up'); await p.until('the menu', `!!document.querySelector('.menu')`); await p.click('.rail button', 'Settings'); await p.click('.categories button', 'Playback');
    await p.until('the languages', body('Audio language'));
    await option('Audio language', 'Last chosen'); await option('Subtitle language', 'Last chosen');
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
    // The card's place and size, seen on the card itself.
    const box = () => p.run(`(() => { const r = document.querySelector('.banner').getBoundingClientRect(), a = document.querySelector('.adjust').getBoundingClientRect(); return { bottom: 1080 - r.bottom, height: r.height, apart: r.top - a.bottom }; })()`);
    await p.run(`[...document.querySelectorAll('.settings button')].find((x) => x.textContent === 'English').focus()`); await p.key('down'); await p.key('ok');
    await p.until('the card over the whole picture', `${focus('.adjust .slider')} && !!document.querySelector('.sample .buttons button') && document.querySelector('video').offsetWidth === 1920`);
    const first = await box();
    await p.shot('card');
    for (let i = 0; i < 12; i++) await p.key('right');
    await p.key('down'); for (let i = 0; i < 10; i++) await p.key('right');
    const largest = await box();
    // Held on one slider, the pointer drifts over the other one.
    const place = (name, along) => p.run(`(() => { const r = [...document.querySelectorAll('.adjust .slider')].find((x) => x.textContent.includes('${name}')).querySelector('.track').getBoundingClientRect(); return [r.left + r.width * ${along}, r.top + r.height / 2]; })()`);
    const held = await p.drag(await place('Bottom', .8), await place('Padding', .25));
    const drifted = await p.run(`[localStorage.getItem('cardBottom'), localStorage.getItem('cardPadding'), document.activeElement.textContent.includes('Bottom')].join()`);
    await held.drop();
    if (drifted !== '40,60,true') throw new Error('the drag left its slider: ' + drifted);
    await p.hover(...await place('Padding', .5)); await p.until('the pointer to be free again', `document.activeElement.textContent.includes('Padding')`);
    if (await p.run(`localStorage.getItem('cardPadding')`) !== '60') throw new Error('the slider still follows');
    await p.click('.adjust .slider', 'Bottom', .5); // the pointer stops at the steps too
    if (await p.run(`Number(localStorage.getItem('cardBottom')) % 10 || document.querySelectorAll('.adjust .mark').length !== 31`)) throw new Error('not on a step');
    if (first.bottom !== 60 || largest.bottom !== 160 || largest.height !== first.height + 64 || largest.apart < 0) throw new Error('the card: ' + JSON.stringify([first, largest]));
    await p.shot('card-pointed');
    await p.key('down'); await p.key('down'); await p.key('ok'); await p.until('the usual size', `localStorage.getItem('cardBottom') === '60' && localStorage.getItem('cardPadding') === '28'`);
    await p.key('up'); await p.key('up'); await p.key('left'); await p.key('back');
    await p.until('the settings again', `!document.querySelector('.adjust') && !document.querySelector('.sample') && document.activeElement.textContent === 'Set its place and size' && document.querySelector('video').offsetWidth === 580 && localStorage.getItem('cardBottom') === '50'`);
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
    await p.click('.buttons .icon'); await p.until('the pause', `${video}.paused`);
    await p.click('.buttons .icon'); await p.until('it to go on', `!${video}.paused`);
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
      await p.until('the login', `!!document.querySelector('.login .main') && !document.querySelector('.menu') && document.querySelector('video').readyState === 0`);
    }
    if (p.errors.length) throw new Error('errors: ' + p.errors.join('\n'));
  } catch (e) { await p.shot('FAILED-recover').catch(() => undefined); throw e; } finally { await p.close(); }
}

async function login(b) {
  const p = await open(b, b.chromium === 87 ? 'hu' : 'en');
  // The page changes under these questions, which is an error to the browser.
  const at = async (what, expression) => { for (let i = 0; i < 150; i++, await wait(100)) if (await p.run(expression).catch(() => false)) return; throw new Error(`waited for: ${what}, at ${await p.run('location.href.split("#")[0] + document.body.innerText').catch((e) => e.message)}`); };
  const field = (name) => `document.activeElement.name === '${name}'`, screen = `location.protocol === 'file:' && !!document.querySelector('.login') && document.activeElement.className === 'main'`;
  const type = async (name, text) => { await at(name, field(name)); await p.key('down'); await at('the button', `document.activeElement.tagName === 'BUTTON'`); await p.key('up'); await at(name, field(name)); await p.type(text); await p.key('down'); await p.run(`document.activeElement.click()`).catch(() => undefined); };
  try {
    await p.until('the login screen', screen);
    // What webOS does with this file.
    if (!b.simulator) {
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(join(root, 'dist/app/webOSUserScripts/userScript.js'), 'utf8') });
      await p.send('Page.resetNavigationHistory'); // the app is the first page on a TV
      await p.key('ok'); await at('Telekom', field('loginId')); await p.key('back'); await at('the way back', screen);
      await p.key('ok'); await type('loginId', 'me'); await type('password', 'old');
      await at('the refusal', `${screen} && !!document.querySelector('.login .trouble')`);
      await p.shot('login-failed');
    }
    await p.run(`localStorage.setItem('language', 'hu')`);
    await p.shot('login');
    if (await p.run(`!!document.querySelector('.login svg, .login .code')`)) throw new Error('a code on the login screen');
    await p.key('right'); await p.until('the corner', focus('.corner')); await p.key('left'); await p.until('the login button', focus('.main'));
    await p.key('down'); await p.key('ok'); await p.until('the check page', focus('.check')); await p.key('back'); await p.until('the button', focus('.login'));
    if (!b.simulator) {
      await p.key('up'); await p.key('ok'); await type('loginId', 'me'); await type('password', 'right');
      await at('the channels', `location.protocol === 'file:' && !!document.querySelector('.rows')`);
    }
    if (p.errors.length) throw new Error('errors: ' + p.errors.join('\n'));
  } catch (e) { await p.shot('FAILED-login').catch(() => undefined); throw e; } finally { await p.close(); }
}

/** Settings to a phone and back, with the page used as a phone would. Also starts from damaged ones. */
async function settings(b) {
  const p = await open(b, 'en');
  const phone = (path, body) => fetch(path, body === undefined ? {} : { method: 'POST', body }).then((r) => r.text());
  const press = (name) => p.run(`[...document.querySelectorAll('button')].filter((x) => x.textContent === '${name}').pop().click()`);
  try {
    await p.until('59 channels', listed(59));
    await p.run(`localStorage.setItem('hidden', 'null'); localStorage.setItem('series', '[null]'); localStorage.setItem('theme', 'pink'); localStorage.setItem('channels', '{"a":1}'); location.reload()`);
    await p.until('the app in spite of damaged settings', `document.readyState === 'complete' && ${listed(59)} && document.documentElement.dataset.theme === 'dark'`);
    const account = async () => {
      await p.run(`[...document.querySelectorAll('.rail button')].find((x) => x.textContent === 'Settings').click()`);
      await p.until('the settings', body('Parental lock'));
      await p.run(`[...document.querySelectorAll('.categories button')].find((x) => x.textContent === 'Account').click()`);
      await p.until('the account', body('Settings of this TV'));
      await p.shot('settings-transfer');
      await press('Export or import');
      await p.until('the code', `/^\\d{6}$/.test($text('.code')) && ${focus('.transfer')}`);
      return (await p.run(`$text('.transfer .big')`)).replace(/\/\/[^:]+/, '//127.0.0.1') + 'settings?c=' + await p.run(`$text('.code')`);
    };
    const at = await account();
    await p.shot('transfer');
    const file = JSON.parse(await phone(at));
    if (file.settings.theme !== 'dark' || file.settings.hidden !== '[]' || Object.keys(file.settings).some((k) => /last|keys|channels|reminders|pin/i.test(k))) throw new Error('wrong file: ' + JSON.stringify(file));
    const send = async (change) => { const said = await phone(at, JSON.stringify({ ...file, settings: { ...file.settings, ...change } })); if (!said) throw new Error('no answer'); };
    await send({}); await p.until('nothing to change', body('the same settings'));
    await send({ theme: 'pink' }); await p.until('the refusal', body('is damaged'));
    await send({ theme: 'light', hidden: '["1","2"]' });
    await p.until('the question', `${body('Import these settings?')} && ${body('Hidden channels')} && ${body('Background')} && document.activeElement.textContent === 'Import'`);
    await p.shot('import');
    await p.key('back'); await p.until('the code again', `!!document.querySelector('.code') && localStorage.getItem('theme') !== 'light'`);
    await send({ theme: 'light', hidden: '["1","2"]', lockAge: '16' });
    await p.until('the question again', `document.activeElement.textContent === 'Import'`);
    await p.key('ok'); await p.until('the PIN pad', focus('.pad'));
    await p.key('back'); await p.until('the question behind it', `document.activeElement.textContent === 'Import' && localStorage.getItem('lockAge') !== '16'`);
    await p.key('ok'); await p.until('the PIN pad again', focus('.pad'));
    for (const d of '1234') await p.key(d);
    await p.until('the new settings', `!document.querySelector('.transfer') && ${body('Settings imported')} && document.documentElement.dataset.theme === 'light' && localStorage.getItem('lockAge') === '16'`);
    await p.run(`[...document.querySelectorAll('.rail button')].find((x) => x.textContent === 'Channels').click()`);
    await p.until('two channels fewer', listed(57));
    if (await phone(at).then(() => true, () => false)) throw new Error('the page is still open');
    if (p.errors.length) throw new Error('errors: ' + p.errors.join('\n'));
  } catch (e) { await p.shot('FAILED-settings').catch(() => undefined); throw e; } finally { await p.close(); }
}

const only = process.argv.slice(2).map(Number).filter(Boolean);
const chosen = process.argv.includes('--simulator') ? [{ tv: 'webOS 26 Simulator', chromium: 'simulator', simulator: true }] : BROWSERS.filter((b) => !only.length || only.includes(b.chromium));
const part = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7), wanted = (name) => !part || part === name;
let failed = false;
const one = async (b, name, job, again = true) => {
  try { await job(b); console.log(`ok      ${b.tv} (Chromium ${b.chromium}) ${name}`); } catch (e) {
    if (again && e.message === STUCK) { console.log(`again   ${b.tv} (Chromium ${b.chromium}) ${name}: it stopped answering`); return one(b, name, job, false); }
    failed = true; console.log(`FAILED  ${b.tv} (Chromium ${b.chromium}) ${name}: ${e.stack}`); }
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
  // One at a time: the page for the phone is one for all.
  if (wanted('settings')) for (const b of chosen) await withService(['--pin'], () => one(b, 'settings', settings));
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
// One at a time: they share the login.
if (wanted('login')) for (const b of chosen) await withService(['--login'], () => one(b, 'login', login));
process.exit(failed ? 1 : 0);
