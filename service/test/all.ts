// The engine's tests, in plain Node so that they run on every version the TVs have.
import * as assert from 'assert';
import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import { Breaks, Channel, Device, Found, PlayRequest, Position, Programme, Stream } from '../../shared/api';
import { createEngine, Engine } from '../src/engine';
import { freshFor } from '../src/guide';
import { mask } from '../src/log';
import { texts } from '../src/loginPage';
import { FILE_LIMIT, readFile, writeFile } from '../../shared/settingsFile';
import { texts as transferTexts } from '../src/transfer';
import { askFullHd } from '../src/playback';
import { State } from '../src/state';
import { DAY, HOUR } from '../src/util';
import { Fake, startFake } from './fakeTelekom';

// Each Node version gets its own ports, so that they can run at the same time.
const PORT = Number(process.env.TEST_PORT || 47820), LOGIN_PORT = PORT + 1, HERE = 'http://127.0.0.1:' + PORT;
interface Reply { status: number; headers: http.IncomingHttpHeaders; text: string; json: any }
function call(url: string, body?: string, headers?: Record<string, string>): Promise<Reply> {
  return new Promise((ok, no) => {
    const m = url.match(/^http:\/\/([^:/]+):(\d+)(.*)$/)!;
    const req = http.request({ hostname: m[1], port: m[2], path: m[3], agent: false, method: body === undefined ? 'GET' : 'POST', headers }, (r) => {
      let text = '';
      r.on('data', (c) => { text += c; });
      r.on('end', () => { let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ } ok({ status: r.statusCode!, headers: r.headers, text, json }); });
    });
    req.on('error', no);
    req.end(body);
  });
}
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

interface World { fake: Fake; engine: Engine; stateFile: string; logFile: string; state(): State; play(id: string, programme?: PlayRequest['programme']): Promise<Reply> }
const tests: [string, boolean, (w: World) => Promise<void>][] = [];
const test = (name: string, loggedIn: boolean, run: (w: World) => Promise<void>) => tests.push([name, loggedIn, run]);

test('masks tokens in the log', false, async () => {
  const s = mask('x#access_token=abc&refresh_token=def&y=1 eyJa.eyJb.c-d');
  assert.strictEqual(s, 'x#access_token=***&refresh_token=***&y=1 ***');
});

test('logs in through the page on the home network', false, async ({ fake, state, logFile }) => {
  assert.strictEqual((await call(HERE + '/api/status')).json.loggedIn, false);
  const refused = await call(HERE + '/api/channels');
  assert.strictEqual(refused.json.code, 'notLoggedIn');
  assert.strictEqual(refused.json.needLogin, true);
  const [page, same] = await Promise.all([call(HERE + '/api/login-page'), call(HERE + '/api/login-page')]);
  assert.strictEqual(page.json.code, same.json.code);
  const at = `http://127.0.0.1:${LOGIN_PORT}`, code: string = page.json.code, token = fake.refresh;
  const send = (address: string, c: string) => call(at + '/login', `address=${encodeURIComponent(address)}&code=${c}`);
  assert.ok((await call(at + '/')).text.indexOf(texts.hu.step1) > 0);
  assert.ok((await call(at + '/', undefined, { 'Accept-Language': 'en-GB' })).text.indexOf(texts.en.step1) > 0);
  assert.strictEqual((await send(token, '1')).status, 403);
  assert.ok((await send('nothing here', code)).text.indexOf(texts.hu.badAddress) > 0);
  assert.ok((await send('eyJold.eyJold.old', code)).text.indexOf(texts.hu.loginExpired) > 0);
  assert.strictEqual((await call(HERE + '/api/status')).json.loggedIn, false);
  assert.strictEqual((await send(`https://x/robots.txt#access_token=x&refresh_token=${token}`, code)).status, 200);
  assert.strictEqual((await call(HERE + '/api/status')).json.loggedIn, true);
  assert.strictEqual(state().refresh_token, fake.refresh, 'the new token is saved');
  await assertRejects(call(at + '/'), 'the login page closes');
  assert.strictEqual(fs.readFileSync(logFile, 'utf8').indexOf('eyJ'), -1, 'no token in the log');
});

test('logs in on the TV', false, async ({ fake, state, logFile }) => {
  const finish = (token: string) => call(HERE + '/api/finish-login', JSON.stringify({ address: `https://x/robots.txt?a=b#access_token=x&refresh_token=${token}` })), status = async () => (await call(HERE + '/api/status')).json;
  assert.strictEqual((await finish(fake.refresh)).json.code, 'badAddress', 'nobody asked for it');
  assert.strictEqual((await status()).loggedIn, false);
  const begun = await call(HERE + '/api/begin-login', '{}');
  assert.ok(begun.json.address.indexOf(fake.url + '/login?') === 0);
  assert.strictEqual((await finish('eyJold.eyJold.old')).json.code, 'loginExpired');
  assert.strictEqual((await status()).loginFailed, true);
  assert.strictEqual((await finish(fake.refresh)).json.code, 'badAddress', 'only once');
  await call(HERE + '/api/begin-login', '{}');
  assert.strictEqual((await status()).loginFailed, false);
  assert.strictEqual((await finish(fake.refresh)).status, 200);
  assert.strictEqual((await status()).loggedIn, true);
  assert.strictEqual(state().refresh_token, fake.refresh);
  assert.strictEqual(fs.readFileSync(logFile, 'utf8').indexOf('eyJ'), -1, 'no token in the log');
});

test('does not open the login on the TV without a network', false, async ({ fake, state }) => {
  await call(HERE + '/api/begin-login', '{}');
  fake.down = true;
  assert.strictEqual((await call(HERE + '/api/begin-login', '{}')).json.code, 'network');
  fake.down = false;
  // A login that is lost on the way is kept, and tried again.
  await call(HERE + '/api/begin-login', '{}');
  fake.down = true;
  const token = fake.refresh;
  assert.strictEqual((await call(HERE + '/api/finish-login', JSON.stringify({ address: '#refresh_token=' + token }))).json.code, 'network');
  fake.down = false;
  assert.strictEqual(state().refresh_token, token);
  assert.strictEqual((await call(HERE + '/api/channels')).status, 200);
});

test('locks the login page after ten wrong codes', false, async () => {
  const code: string = (await call(HERE + '/api/login-page')).json.code;
  for (let i = 0; i < 10; i++) await call(`http://127.0.0.1:${LOGIN_PORT}/login`, 'address=x&code=1');
  assert.ok((await call(`http://127.0.0.1:${LOGIN_PORT}/login`, 'address=x&code=' + code)).text.indexOf(texts.hu.locked) > 0);
});

test('gives settings to a phone and takes them back', true, async ({ logFile, stateFile }) => {
  const mine = writeFile({ theme: 'light' }), page = (await call(HERE + '/api/transfer', JSON.stringify({ file: mine }))).json, at = `http://127.0.0.1:${LOGIN_PORT}`, c = '?c=' + page.code;
  const t = transferTexts.hu, sent = async () => (await call(HERE + '/api/transfer')).json.file;
  assert.ok((await call(at + '/')).text.indexOf('type="file"') < 0, 'nothing without the code');
  assert.strictEqual((await call(at + '/settings')).status, 403);
  assert.strictEqual((await call(at + '/settings?c=1', mine)).status, 403);
  assert.ok((await call(at + '/' + c)).text.indexOf(t.save) > 0);
  const got = await call(at + '/settings' + c);
  assert.strictEqual(got.text, mine);
  assert.ok(/^attachment; filename="tvgo-webos-settings-[\d-]+\.json"$/.test(String(got.headers['content-disposition'])));
  assert.strictEqual((await call(at + '/settings' + c, 'a holiday photo')).text, t.fileForeign);
  assert.strictEqual((await call(at + '/settings' + c, JSON.stringify({ app: 'TVGO-WebOS', format: 99, settings: {} }))).text, t.fileNewer);
  assert.strictEqual((await call(at + '/settings' + c, 'x'.repeat(FILE_LIMIT + 1), { 'Content-Length': String(FILE_LIMIT + 1) })).status, 413);
  assert.strictEqual(await sent(), null);
  assert.strictEqual((await call(at + '/settings' + c, mine)).text, t.done);
  assert.deepStrictEqual(readFile(await sent()), { settings: { theme: 'light' } });
  assert.strictEqual(await sent(), null, 'only once');
  // Asking for the other page closes this one, and its code is of no use there.
  const login = (await call(HERE + '/api/login-page')).json;
  assert.notStrictEqual(login.code, page.code);
  assert.strictEqual((await call(at + '/settings?c=' + login.code)).status, 404);
  await call(HERE + '/api/transfer', JSON.stringify({ file: mine }));
  await call(HERE + '/api/close-transfer', '{}');
  await assertRejects(call(at + '/'), 'the page closes');
  assert.ok(fs.existsSync(stateFile) && fs.readFileSync(logFile, 'utf8').indexOf(page.code) < 0, 'no code in the log');
});

test('counts wrong codes in the address too', false, async () => {
  const code: string = (await call(HERE + '/api/login-page')).json.code, at = `http://127.0.0.1:${LOGIN_PORT}/?c=`;
  assert.ok((await call(at + code)).text.indexOf(`value="${code}"`) > 0);
  for (let i = 0; i < 10; i++) await call(at + i);
  assert.ok((await call(at + code)).text.indexOf(`value="${code}"`) < 0);
});

test('answers only those who know its key', false, async ({ fake, stateFile }) => {
  const engine = createEngine({ stateFile, certs: path.join(__dirname, '../service/certs'), port: PORT + 2, base: fake.url, key: 'secret' }), at = `http://127.0.0.1:${PORT + 2}`, host = fake.url.slice(7);
  await new Promise<void>((ok, no) => engine.start((e) => (e ? no(e) : ok())));
  try {
    assert.strictEqual((await call(at + '/api/status')).status, 403);
    assert.strictEqual((await call(`${at}/p/http/${host}/media/segment`)).status, 403);
    assert.strictEqual((await call(at + '/secret/api/status')).json.loggedIn, false);
    assert.strictEqual((await call(`${at}/secret/p/http/${host}/media/segment`)).text, 'segment');
    assert.strictEqual((await call(`${at}/secret/p/http/${host}/media/moved`)).headers.location, `/secret/p/http/${host}/media/segment?x=1`);
  } finally { await engine.end(); }
});

test('uses each refresh token once', true, async ({ fake, state }) => {
  await Promise.all([call(HERE + '/api/channels'), call(HERE + '/api/channels'), call(HERE + '/api/channels')]);
  assert.strictEqual(fake.seen.renewals.length, 1);
  assert.strictEqual(state().refresh_token, fake.refresh);
});

test('lists channels in order, without the internal ids', true, async () => {
  const list = (await call(HERE + '/api/channels')).json;
  assert.strictEqual(list.length, 60);
  assert.deepStrictEqual(Object.keys(list[0]).sort(), ['adult', 'catchup', 'favourite', 'genres', 'id', 'logo', 'name', 'number', 'radio']);
  assert.strictEqual(list[0].number, 1);
  assert.strictEqual(list[59].radio, true);
});

test('changes favourites and the order on the account', true, async ({ fake }) => {
  const list = async (): Promise<Channel[]> => (await call(HERE + '/api/channels')).json;
  const favourites = async () => (await list()).filter((c) => c.favourite).map((c) => c.id);
  assert.deepStrictEqual(await favourites(), ['2', '42']);
  // New ones go last, also when two are chosen at the same time.
  await Promise.all([call(HERE + '/api/favourite', '{"id":"5","on":true}'), call(HERE + '/api/favourite', '{"id":"4","on":true}')]);
  assert.deepStrictEqual(await favourites(), ['2', '42', '5', '4']);
  await call(HERE + '/api/favourite', '{"id":"4","on":false}');
  await call(HERE + '/api/favourite', '{"id":"2","on":false}');
  assert.deepStrictEqual(await favourites(), ['42', '5']);
  // Without the order it is still a favourite.
  fake.once['/bff/epg/channel/order'] = { status: 500, body: {} };
  assert.strictEqual((await call(HERE + '/api/favourite', '{"id":"6","on":true}')).status, 200);
  await call(HERE + '/api/favourite', '{"id":"6","on":false}');
  assert.strictEqual((await call(HERE + '/api/favourite', '{"id":"none","on":true}')).json.code, 'unknownChannel');
  // Set in Telekom's own app since; 777 is not in the subscription.
  fake.order = [3, 1, 777, 2];
  await call(HERE + '/api/move', '{"id":"60","before":"1"}');
  assert.deepStrictEqual((await list()).slice(0, 5).map((c) => c.id), ['3', '60', '1', '2', '4']);
  assert.strictEqual(fake.order.length, 61);
  assert.strictEqual(fake.order[3], 777);
  await call(HERE + '/api/move', '{"id":"3","before":null}');
  assert.strictEqual((await list())[59]!.id, '3');
  const before = fake.order;
  fake.once['/bff/epg/channel/order'] = { status: 500, body: {} };
  assert.strictEqual((await call(HERE + '/api/move', '{"id":"3","before":"1"}')).status, 500);
  assert.strictEqual(fake.order, before, 'nothing is saved without knowing the order');
});

test('lists channels even when the own lists fail', true, async ({ fake }) => {
  fake.once['/bff/epg/channel/order'] = { status: 500, body: {} };
  fake.once['/bff/epg/channel/favourite'] = { status: 500, body: {} };
  assert.strictEqual((await call(HERE + '/api/channels')).json.length, 60);
});

test('keeps the guide on the TV', true, async ({ fake, stateFile }) => {
  const block = 3 * HOUR, start = Math.floor(Date.now() / block) * block;
  const get = async (from: number, to: number): Promise<Record<string, Programme[]>> => (await call(`${HERE}/api/guide?from=${from}&to=${to}`)).json;
  const [d, same] = await Promise.all([get(start + 1, start + 2 * block), get(start + 1, start + block)]);
  assert.strictEqual(fake.seen.guide.length, 2, 'each block is asked for once');
  assert.ok(same['1']!.length < d['1']!.length);
  assert.strictEqual(d['7'], undefined);
  Object.keys(d).forEach((id) => d[id]!.forEach((p, i, all) => { if (i) assert.strictEqual(p.start, all[i - 1]!.end, 'no gap, nothing twice'); }));
  const p = d['2']![0]!;
  assert.strictEqual(p.catchup, true);
  assert.strictEqual((p as { plot?: string }).plot, undefined);
  assert.strictEqual((await call(`${HERE}/api/plot?channel=2&start=${p.start}`)).json.plot, p.title + ': miről szól ez az adás.');
  await wait(50);
  assert.strictEqual(fs.readdirSync(path.join(path.dirname(stateFile), 'guide')).length, 2);
  assert.deepStrictEqual(await get(start + 20 * DAY, start + 20 * DAY + 1), {});
  fake.down = true;
  assert.ok((await get(start, start + 1))['1'], 'it still works offline');
});

test('knows how long the guide stays good', false, async () => {
  assert.strictEqual(freshFor(0, 3 * HOUR), Infinity);
  assert.strictEqual(freshFor(0, 3 * HOUR - 1), HOUR);
  assert.strictEqual(freshFor(3 * DAY, 0), DAY / 2);
});

test('renews a token that Telekom refuses early', true, async ({ fake }) => {
  await call(HERE + '/api/channels');
  await call(HERE + '/api/channels');
  fake.once['/bff/user/account'] = { status: 401, body: {} };
  assert.strictEqual((await call(HERE + '/api/channels')).status, 200);
});

test('leaves an address without a device class alone', false, async () => {
  assert.strictEqual(askFullHd('https://cdn/index.mpd?start=LIVE', 0), undefined);
  assert.strictEqual(askFullHd('https://cdn/index.mpd', 0), undefined);
});

test('plays, gets a licence and closes the session', true, async ({ fake, state, play }) => {
  assert.strictEqual((await call(HERE + '/api/license', 'x')).json.code, 'noStream');
  const r = await play('3');
  assert.strictEqual(r.json.type, 'dash');
  assert.ok(/angel-one\/dash\.mpd\?c=m3&device=mgr_live_dash_sd_reach_wv3_v2&start=LIVE&end=END$/.test(r.json.manifest));
  const full = r.json.fullHd, times = full.manifest.match(/&device=mgr_live_dash_sd_AndroidSTB_wv1_v2&start=([\d:TZ-]+)&end=([\d:TZ-]+)$/);
  assert.ok(times, full.manifest);
  assert.ok(Math.abs(Date.parse(times[2]) - full.until) < 1000 && full.until - Date.parse(times[1]) > 6 * 3600 * 1000);
  assert.strictEqual(state().sessions!.length, 1);
  assert.strictEqual((await call(HERE + '/api/license', 'challenge-challenge')).text, 'licence:challenge-challenge');
  await play('4');
  assert.strictEqual(fake.seen.open.length, 1, 'the first one was closed');
  assert.strictEqual(fake.seen.registrations, 1);
  await call(HERE + '/api/stop', '{}');
  assert.deepStrictEqual(fake.seen.open, []);
  assert.deepStrictEqual(state().sessions, []);
});

test('gives a licence that is asked for together with its channel', true, async ({ fake }) => {
  fake.slowRoll = 200;
  const start = (turn: number, id: string) => call(HERE + '/api/play', JSON.stringify({ id, turn })), licence = (turn: number) => call(`${HERE}/api/license?turn=${turn}`, 'challenge-challenge');
  const [early, first] = await Promise.all([licence(1), start(1, '3')]);
  assert.strictEqual(first.status, 200);
  assert.strictEqual(early.text, 'licence:challenge-challenge');
  // Three fast changes: the one in the middle never reaches Telekom, and an old channel's request gets nothing.
  const all = [start(2, '4')];
  await wait(50);
  all.push(start(3, '5'), start(4, '6'));
  await wait(50);
  const [old, last] = await Promise.all([licence(2), licence(4)]);
  assert.strictEqual(old.json.code, 'overtaken');
  assert.strictEqual(last.text, 'licence:challenge-challenge');
  assert.deepStrictEqual((await Promise.all(all)).map((r) => r.status === 200), [true, false, true]);
  assert.strictEqual(fake.seen.rolls.length, 3);
  await wait(50);
  assert.strictEqual(fake.seen.open.length, 1);
});

test('tells ahead where a channel will be, without opening it', true, async ({ fake, play }) => {
  const ahead = async (id: string): Promise<Stream | null> => (await call(HERE + '/api/ahead?id=' + id)).json;
  assert.strictEqual(await ahead('4'), null, 'nothing is known before the first channel');
  await play('3');
  const guess = (await ahead('4'))!;
  assert.strictEqual(fake.seen.rolls.length, 1);
  assert.strictEqual(fake.seen.open.length, 1);
  const real: Stream = (await play('4')).json, bare = (x: string) => x.replace(/(start|end)=[^&]*/g, '');
  assert.strictEqual(guess.manifest, real.manifest);
  assert.strictEqual(bare(guess.fullHd!.manifest), bare(real.fullHd!.manifest));
});

test('makes room when there are too many streams', true, async ({ fake, play, state }) => {
  await play('3');
  fake.once['/v1/client/roll'] = { body: { result: 'failure', response: { code: '2413', message: 'too many' } } };
  assert.strictEqual((await play('4')).status, 200);
  assert.strictEqual(fake.seen.open.length, 1);
  assert.strictEqual(state().sessions!.length, 1);
});

test('starts the last channel from the list as it was', true, async ({ fake, stateFile }) => {
  await call(HERE + '/api/channels');
  const file = path.join(path.dirname(stateFile), 'channels.json'), kept = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.strictEqual(kept.list.length, 60);
  assert.strictEqual(fake.seen.open.length, 0);
  await call(HERE + '/api/logout', '{}');
  assert.ok(!fs.existsSync(file), 'gone with the login');
});

test('plays programmes from their beginning', true, async ({ fake, play }) => {
  const HALF = HOUR / 2, now = Math.floor(Date.now() / 1000) * 1000, at = (t: number) => new Date(t).toISOString().replace('.000', '');
  const from = async (start: number, end: number): Promise<Stream> => (await play('4', { start, end })).json;
  const over = await from(now - 3 * HOUR, now - 2 * HOUR);
  assert.deepStrictEqual(fake.seen.rolls[0], { isLive: false, rightsMode: 'VOD_STREAMING', startTime: at(now - 3 * HOUR), inhome: 'yes' });
  assert.strictEqual(over.fullHd!.until, null);
  assert.ok(over.fullHd!.manifest.indexOf(`start=${at(now - 3 * HOUR)}&end=${at(now - 2 * HOUR)}`) > 0);
  const on = await from(now - HALF, now + HALF);
  assert.strictEqual(fake.seen.rolls[1]!.isLive, true);
  assert.ok(on.manifest.indexOf('start=' + at(now - HALF)) > 0);
  assert.ok(on.fullHd!.manifest.indexOf('start=' + at(now - HALF)) > 0 && on.fullHd!.until! > now + 5 * HOUR);
  fake.once['/v1/client/roll'] = { body: { result: 'failure', response: { code: '2425', message: 'gone' } } };
  assert.strictEqual((await play('4', { start: 0, end: 1000 })).json.code, 'notInArchive');
});

test('saves how far a programme was watched', true, async ({ fake }) => {
  const end = Math.floor(Date.now() / HOUR) * HOUR, start = end - HOUR;
  const list = async (): Promise<Position[]> => (await call(HERE + '/api/positions')).json;
  fake.bookmarks = [{ id: 'a_film', bookmark_type: 'Video' }, { id: '1004_2020-01-01T00:00:00Z_2020-01-01T01:00:00Z' }];
  assert.deepStrictEqual(await list(), []);
  assert.strictEqual((await call(HERE + '/api/position', JSON.stringify({ channel: '4', programme: 'p', start, end, seconds: 3700.5, runtime: 3600.4 }))).status, 200);
  const [p] = await list();
  assert.strictEqual(p!.channel, '4');
  assert.strictEqual(p!.start, start);
  assert.strictEqual(p!.seconds, 3600, 'not past its end');
  await call(HERE + '/api/forget', JSON.stringify({ id: p!.id }));
  assert.deepStrictEqual(await list(), []);
  assert.strictEqual(fake.bookmarks.length, 2);
});

test('finds programmes by their title', true, async () => {
  const found: Found[] = (await call(`${HERE}/api/search?text=${encodeURIComponent('különkiadás')}`)).json;
  const days = found.map((f) => `${f.channel} ${Math.round((f.programme.start - Date.now()) / DAY)}`);
  assert.deepStrictEqual(days, ['4 0', '2 1', '2 -1'], 'on now, then coming, then watchable afterwards');
  assert.strictEqual(found[0]!.programme.title, 'Különkiadás');
  // From the guide too, whatever the accents.
  const news: Found[] = (await call(`${HERE}/api/search?text=hirado`)).json;
  assert.ok(news.length > 10 && news.every((f) => f.programme.title === 'Híradó' && f.programme.end > Date.now()));
  assert.deepStrictEqual((await call(`${HERE}/api/search?text=nothing`)).json, []);
});

test('lists the episodes of the followed series', true, async () => {
  const now = Date.now(), ask = async (series: string): Promise<Found[]> => (await call(`${HERE}/api/episodes?series=${series}`)).json;
  const special = (await ask('s7')).map((f) => `${f.channel} ${Math.round((f.programme.start - now) / DAY)}`);
  assert.deepStrictEqual(special, ['4 0', '2 1', '2 -1'], 'what Telekom tells');
  const found = await ask('s0,s1'), news = found.filter((f) => f.programme.series === 's0');
  assert.ok(news.length > 20 && news.some((f) => f.programme.start > now + 20 * HOUR), 'a day of the guide');
  assert.strictEqual(new Set(found.map((f) => f.channel + f.programme.start + f.programme.series)).size, found.length, 'each once');
  assert.deepStrictEqual((await call(`${HERE}/api/episodes?series=`)).json, []);
});

test('finds the advertising in a finished programme, without opening it', true, async ({ fake, play }) => {
  // An hour is only looked at a minute after its end.
  const end = Math.floor((Date.now() - 61000) / HOUR) * HOUR, start = end - HOUR;
  const ask = async (channel: string) => (await call(`${HERE}/api/breaks?channel=${channel}&start=${start}&end=${end}&from=${start}`)).json as Breaks;
  await play('2');
  const rolls = fake.seen.rolls.length;
  let d = await ask('6');
  for (let i = 0; i < 600 && !d.done; i++) { await wait(50); d = await ask('6'); }
  assert.strictEqual(d.done, true);
  assert.strictEqual(d.breaks.length, 1);
  const [from, to] = [d.breaks[0]!.from, d.breaks[0]!.to].map((t) => (t - start) / 60000) as [number, number];
  assert.ok(Math.abs(from - 20) < .5 && Math.abs(to - 26) < .5, `${from}–${to}`);
  assert.strictEqual(fake.seen.pieces, 6 * 900, 'its hour and the five before, each piece once');
  assert.strictEqual(fake.seen.rolls.length, rolls);
  d = await ask('2');
  for (let i = 0; i < 100 && !d.done; i++) { await wait(20); d = await ask('2'); }
  assert.deepStrictEqual(d, { breaks: [], done: true }, 'a stream of another kind');
});

test('tells of the last trouble, without tokens', true, async () => {
  await call(HERE + '/api/log', 'fine');
  await call(HERE + '/api/log', 'trouble with ?access_token=secret123');
  const lines: string[] = (await call(HERE + '/api/troubles')).json;
  assert.ok(/trouble with/.test(lines[0]!) && lines.join().indexOf('secret123') < 0 && !lines.some((l) => /fine$/.test(l)));
});

test('checks the parental lock PIN', true, async ({ fake }) => {
  assert.strictEqual((await call(HERE + '/api/parental')).json.pin, false);
  fake.pin = '1234';
  assert.strictEqual((await call(HERE + '/api/parental')).json.pin, true);
  assert.strictEqual((await call(HERE + '/api/pin', '{"pin":"1234"}')).json.right, true);
  assert.strictEqual((await call(HERE + '/api/pin', '{"pin":"4321"}')).json.right, false);
});

test('lists and removes devices, and logs out', true, async ({ fake, play, state }) => {
  const list = async (): Promise<Device[]> => (await call(HERE + '/api/devices')).json;
  assert.deepStrictEqual((await list()).map((d) => [d.name, d.current]), [['Tévé', true], ['Telefon', false]]);
  await call(HERE + '/api/remove-device', '{"id":"phone"}');
  assert.strictEqual((await list()).length, 1);
  await play('3');
  assert.strictEqual((await call(HERE + '/api/logout', '{}')).status, 200);
  assert.deepStrictEqual(fake.seen.open, []);
  assert.deepStrictEqual(fake.devices.map((d) => d.id), ['box']);
  assert.strictEqual((await call(HERE + '/api/status')).json.loggedIn, false);
  assert.strictEqual(JSON.stringify(state()).indexOf('eyJ'), -1, 'no token is left');
});

test('a stop during a start leaves no session open', true, async ({ fake, play }) => {
  await call(HERE + '/api/channels');
  fake.slowRoll = 150;
  const starting = play('3');
  await wait(80);
  await call(HERE + '/api/stop', '{}');
  await starting;
  assert.deepStrictEqual(fake.seen.open, []);
});

test('closes what an earlier run left open', true, async ({ fake, engine, play }) => {
  await play('3');
  const left = fake.seen.open[0];
  await play('3');
  assert.ok(fake.seen.open.indexOf(left!) < 0);
  await engine.stop();
  assert.deepStrictEqual(fake.seen.open, []);
});

test('re-adds a device that was dropped', true, async ({ fake, play }) => {
  await play('3');
  const before = fake.seen.accounts;
  fake.once['/v1/client/roll'] = { body: { result: 'failure', response: { code: '3008', message: 'gone' } } };
  assert.strictEqual((await play('5')).status, 200);
  assert.strictEqual(fake.seen.accounts, before + 1);
  assert.strictEqual(fake.seen.registrations, 2);
});

test('names the errors the app can explain', true, async ({ fake, play }) => {
  const roll = (code: string) => { fake.once['/v1/client/roll'] = { body: { result: 'failure', response: { code, message: 'no' } } }; };
  roll('7027'); assert.strictEqual((await play('3')).json.code, 'vpn');
  roll('3097'); assert.strictEqual((await play('3')).json.code, 'notSubscribed');
  roll('1'); assert.strictEqual((await play('3')).json.code, 'telekom');
  assert.strictEqual((await play('none')).json.code, 'unknownChannel');
  fake.once['/v1/client/get-widevine-license'] = { status: 500, body: '<code>12</code><message>no key</message>' };
  await play('3');
  const refused = await call(HERE + '/api/license', 'challenge-challenge');
  assert.strictEqual(refused.status, 403);
  assert.strictEqual(refused.json.code, 'licence');
});

test('passes media through', false, async ({ fake }) => {
  const host = fake.url.replace('http://', '');
  const r = await call(`${HERE}/p/http/${host}/media/segment?a=b`, undefined, { Range: 'bytes=0-9' });
  assert.strictEqual(r.status, 206);
  assert.strictEqual(r.text, 'segment?a=b');
  assert.strictEqual(r.headers['access-control-allow-origin'], '*');
  assert.strictEqual(fake.seen.range, 'bytes=0-9');
  assert.strictEqual((await call(`${HERE}/p/http/${host}/media/moved`)).headers.location, `/p/http/${host}/media/segment?x=1`);
  assert.strictEqual((await call(`${HERE}/p/http/127.0.0.1:9/x`)).status, 502);
  for (let i = 0; i < 30; i++) assert.strictEqual((await call(`${HERE}/p/http/${host}/media/segment`)).text, 'segment');
});

function empty(dir: string): void {
  fs.readdirSync(dir).map((f) => path.join(dir, f)).forEach((f) => { if (fs.statSync(f).isDirectory()) empty(f); else fs.unlinkSync(f); });
  fs.rmdirSync(dir);
}

async function assertRejects(p: Promise<unknown>, what: string): Promise<void> {
  let failed = false;
  try { await p; } catch (e) { failed = true; }
  assert.ok(failed, what);
}

(async () => {
  let failures = 0;
  for (const [name, loggedIn, run] of tests) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tvgo-test-')), stateFile = path.join(dir, 'state.json'), logFile = path.join(dir, 'log.txt');
    const fake = await startFake();
    if (loggedIn) fs.writeFileSync(stateFile, JSON.stringify({ refresh_token: fake.refresh }));
    const engine = createEngine({ stateFile, logFile, certs: path.join(__dirname, '../service/certs'), port: PORT, loginPort: LOGIN_PORT, base: fake.url, amp: fake.url + '/' });
    await new Promise<void>((ok, no) => engine.start((e) => (e ? no(e) : ok())));
    try {
      await run({ fake, engine, stateFile, logFile, state: () => JSON.parse(fs.readFileSync(stateFile, 'utf8')), play: (id, programme) => call(HERE + '/api/play', JSON.stringify({ id, programme })) });
    } catch (e) {
      failures++;
      console.log(`  FAILED ${name}\n${(e as Error).stack}`);
    }
    await engine.end();
    fake.stop();
    empty(dir);
  }
  console.log(`node ${process.version}: ${tests.length - failures} of ${tests.length} passed`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });
