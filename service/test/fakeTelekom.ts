// A stand-in for Telekom's servers: enough of the protocol to log in, list channels and open streams.
import * as crypto from 'crypto';
import * as http from 'http';
import { URL, URLSearchParams } from 'url';
import { demo, demoLogo, demoLong } from './demo';
import { sendStream, streamFile } from './stream';

/** 1920x1080, clear except for a white bar from 600 to 1304 across and 830 to 970 down. */
const BAR = 'iVBORw0KGgoAAAANSUhEUgAAB4AAAAQ4AQMAAADSHVMAAAAABlBMVEUAAAD///+l2Z/dAAAAAnRSTlMA/1uRIrUAAAF6SURBVHja7c8BCQAACAOw9y+tKQ6CW4MlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMBdUyIsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD8sjyXyoroHDA0AAAAASUVORK5CYII=';

const NAMES = ['Első', 'Hírek', 'Sport', 'Film', 'Mese', 'Zene', 'Tudomány', 'Utazás', 'Konyha', 'Történelem', 'Természet', 'Klasszikus'];
const jwt = (name: string) => `eyJ${name}.eyJbody.signature`;

export interface Fake {
  url: string;
  /** What happened, for the tests to look at. */
  seen: { renewals: string[]; open: string[]; beacons: number; registrations: number; accounts: number; pieces: number; range?: string; guide: string[]; rolls: { isLive: boolean; startTime?: string }[] };
  /** The refresh token that works next. */
  refresh: string;
  /** Answers to give once, by path. */
  once: Record<string, { status?: number; body: unknown }>;
  /** Milliseconds that opening a stream takes. */
  slowRoll: number;
  /** Refuses every channel, as if none were in the subscription. */
  refuse: boolean;
  /** Hangs up on everyone, like a lost connection. */
  down: boolean;
  devices: { id: string; name: string; device_type: string }[];
  /** The account's parental lock PIN, if it has one. */
  pin: string;
  bookmarks: Record<string, unknown>[];
  favourites: number[];
  order: number[];
  /** Made-up channels that look real, for pictures of the app. */
  demo: boolean;
  stop(): void;
}

/** Only for these tests. Node 8 cannot make keys, so this one is written out. */
const KEY = { publicKey: 'MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDZWGhLhn52CJqoTHoR0Aq9nCqTBKDm3d3sFg/8bCbMQVAZmzVAbPQ1bHTv32qA6G8NtFm9nyXTEuHicl9b1C0b+nEr7ngJ3no/oqFkzNDcyxFQYZXPrhZTL8SDgUgcu2p5P400qucTbri46gXOF/PM1X4909Ct9ZGueqyxKIUWaQIDAQAB', privateKey: 'MIICXQIBAAKBgQDZWGhLhn52CJqoTHoR0Aq9nCqTBKDm3d3sFg/8bCbMQVAZmzVAbPQ1bHTv32qA6G8NtFm9nyXTEuHicl9b1C0b+nEr7ngJ3no/oqFkzNDcyxFQYZXPrhZTL8SDgUgcu2p5P400qucTbri46gXOF/PM1X4909Ct9ZGueqyxKIUWaQIDAQABAoGBAK+BhU6ff1Te48xNXTEvFs0/4t0vGqLyu/adZjFGQBomD4Ft5JVupdDSEKd2eLE5gBvH68OEVO3ZzI+oHbqwXe9B1Qf1r4J08i0+7d0eYk6liqSNoGrPR2W14KpyT6tNftwrKEEW0I38hLEBidAeYzsNs5BsXTiKH8VZWApVpl01AkEA7phijNmq/pxVKVP68UKYBnKsVDLVNDrtHeFlImxkYVOj9fo5nqxoQjv/ypNGr9/nin0byOGz0NV/xR2ZZLytlwJBAOkzMZ03zDZGNZVoO1hH+yc6ikIKt8x7z88q/viZlcc5l2v8QD3ZHSDHBKmdMkqit76OpoZgQAhWiqS31IMM2/8CQAsgL/hBbifRQmda8yis4knqrv5+IFL/LG9oQz8Hruaa79pYgLdVcscj5RmdJH6vAi0DCHiljaz/R6X5a123LqECQG6CjSN0+rhJo0DvSRg33EQl0LklPR6RGdSSCowitEDaAPDydDsa9VvAFGyQivGllK+gCDgryoxo/oC6gOGtqV8CQQDKw3RPyvoCIVlskH2bfzxsOqHR+h4gezMwrUU1Negtdukod6AM4ycKbhYWscVONZ3J0JDr4ZgLHizXjFTbr3H6' };
const HOUR = 3600 * 1000;
const SHOWS = ['Híradó', 'Reggeli műsor', 'Főzőklub', 'Az elveszett város titka és más történetek', 'Magazin', 'Kvíz', 'Dokumentumfilm'];
/** The last one is found by search only. */
const TITLES = SHOWS.concat('Különkiadás');
/** Three hours of every channel. Lengths differ by channel, and some programmes go on into the next block. */
function schedule(from: number): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {}, iso = (t: number) => new Date(t).toISOString().replace('.000', '');
  for (let i = 1; i <= 60; i++) {
    if (i === 7) continue; // a channel without a guide
    const length = [0.5, 1, 1.5, 2.5][i % 4]! * HOUR, list: unknown[] = [];
    for (let n = Math.floor(from / length); n * length < from + 3 * HOUR; n++) {
      const title = SHOWS[(n + i) % SHOWS.length]!;
      list.push({
        slot_type: 'schedule', program_id: `p${i}-${n}`, series_id: 's' + (n + i) % SHOWS.length, start_time: iso(n * length), end_time: iso((n + 1) * length),
        description: title, episode_name: n % 2 ? 'Második rész' : null, season_number: 1, episode_number: n % 20, genres: [{ name: 'Magazin' }], ratings: '12+',
        full_description: `${title}: miről szól ez az adás.`, content_flags: i % 2 ? [] : ['ct'],
      });
    }
    out[1000 + i] = list;
  }
  return out;
}

export function startFake(port = 0): Promise<Fake> {
  let serial = 1, access = '';
  const fake: Fake = { url: '', seen: { renewals: [], open: [], beacons: 0, registrations: 0, accounts: 0, pieces: 0, guide: [], rolls: [] }, bookmarks: [], devices: [{ id: 'device-1', name: 'Tévé', device_type: 'web' }, { id: 'phone', name: 'Telefon', device_type: 'android' }, { id: 'box', name: 'Doboz', device_type: 'AndroidStb' }], pin: '', favourites: [2, 42], order: [], demo: false, refresh: jwt('refresh1'), once: {}, slowRoll: 0, refuse: false, down: false, stop: () => server.close() };

  const server = http.createServer((req, res) => {
    if (fake.down) return req.socket.destroy();
    const u = new URL((req.url || '/').replace(/^\/+/, '/'), fake.url), q = u.searchParams, path = u.pathname;
    const json = (body: unknown, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    const amp = (response: unknown) => json({ result: 'success', response });
    const parts: Buffer[] = [];
    req.on('data', (c: Buffer) => parts.push(c));
    req.on('end', () => {
      const once = fake.once[path];
      if (once) { delete fake.once[path]; return json(once.body, once.status); }
      if (path.indexOf('/bff/user') === 0 || path.indexOf('/bff/epg') === 0 || path.indexOf('/bff/details') === 0 || path.indexOf('/bff/delete') === 0 || path.indexOf('/bff/setting') === 0 || path.indexOf('/bff/search') === 0) {
        if (req.headers.bff_token !== access) return json({ message: 'token expired' }, 401);
      }
      if (path.indexOf('/v1/') === 0 && req.headers.authorizationtoken !== access) return json({ result: 'failure', response: { code: 401, message: 'token' } });
      const made = fake.demo ? demo(path, q, fake.url) : undefined;
      if (made) return json(made);
      switch (path) {
        case '/epg':
          res.writeHead(200, { 'Set-Cookie': ['deviceId=device-1; Path=/', 'sessionId=session-1; Path=/'] });
          return res.end(`<script>window.APP_CONSTANTS = ${JSON.stringify({ BFF_BASE_URL: fake.url + '/bff', NATCO_KEY: 'n', CMS_CONFIGURATION_API_KEY: 'k', APP_VERSION: '9.9' })}</script><script>x = {"rsaPublicKey":"${KEY.publicKey.replace(/\//g, '\\u002F')}"}</script>`);
        case '/bff/tenant/config':
          return json({ login_url: fake.url + '/login?redirect=${redirectUri}', refresh_login_url: fake.url + '/refresh/sts_slot?token=${refreshToken}&amp;redirect=${redirectUri}' });
        // Two pages, as Telekom's own; the password "old" gives a login that no longer works.
        case '/login': case '/password':
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          return res.end(`<!doctype html><title>Telekom TV</title><form action="${path === '/login' ? '/password' : '/entered'}"><input type="hidden" name="redirect" value="${q.get('redirect')}">` +
            `<input name="${path === '/login' ? 'loginId' : 'password'}" autofocus><button>Tovább</button></form>`);
        case '/entered':
          res.writeHead(302, { Location: `${q.get('redirect')}#access_token=x&refresh_token=${q.get('password') === 'old' ? jwt('old') : fake.refresh}` });
          return res.end();
        case '/robots.txt': return res.end('User-agent: *');
        case '/refresh/Green': {
          const given = q.get('token') || '';
          fake.seen.renewals.push(given);
          if (given !== fake.refresh) return res.end('login form');
          serial++;
          access = jwt('access' + serial);
          fake.refresh = jwt('refresh' + serial);
          res.writeHead(302, { Location: `${q.get('redirect')}#` + new URLSearchParams({ access_token: access, refresh_token: fake.refresh, expires_in: '3600' }) });
          return res.end();
        }
        case '/bff/user/account':
          fake.seen.accounts++;
          return json({ account_id: 'a', user_id: 'u', channelMap_id: '7', account_type: 'Családi' });
        case '/bff/epg/channel/subscriptions': {
          const channels: unknown[] = [], serviceCollection_service_map: Record<string, unknown> = {}, services_map: Record<string, unknown> = {};
          for (let i = 60; i > 0; i--) {
            // Two of them are the same channel, as with Telekom.
            const name = i === 49 ? 'Páros HD' : i === 50 ? 'Páros' : NAMES[(i - 1) % NAMES.length]! + (i > NAMES.length ? ' ' + Math.ceil(i / NAMES.length) : '');
            channels.push({ service_collection_id: i, title: name, channel_number: i, is_audio: i > 55, station_id: 1000 + i, is_catchup_enabled: i % 2 === 0, genres: i > 55 ? [] : [{ name: 'x', localised_name: i % 3 ? 'Szórakoztató' : 'Hírek' }], channel_logo: `${fake.url}/logo/${i}.svg` });
            serviceCollection_service_map[i] = { service_ids: ['s' + i] };
            services_map['s' + i] = { media_id: 'm' + i };
          }
          channels.push({ service_collection_id: 99, type: 'synthetic', title: 'Not a channel' });
          return json({ channels, serviceCollection_service_map, services_map });
        }
        case '/bff/epg/channel/favourite': {
          if (req.method === 'POST') {
            const { add_keys = [], delete_keys = [] } = JSON.parse(Buffer.concat(parts).toString()) as { add_keys?: number[]; delete_keys?: number[] };
            fake.favourites = fake.favourites.filter((n) => delete_keys.indexOf(n) < 0).concat(add_keys);
            return json({});
          }
          return json({ channels: fake.favourites.map((n) => ({ service_collection_id: n })) });
        }
        case '/bff/epg/channel/order':
          if (req.method === 'POST') { fake.order = JSON.parse(Buffer.concat(parts).toString()).channel_order; return json({}); }
          return json({ channel_order: fake.order });
        case '/bff/epg/channel/schedules': {
          const start = Date.parse(`${q.get('date')}T00:00:00Z`) + Number(q.get('hour_offset')) * HOUR;
          fake.seen.guide.push(new Date(start).toISOString().slice(0, 13));
          if (Math.abs(start - Date.now()) > 9 * 24 * HOUR) return json({ message: 'out of range' }, 400);
          return json({ channels: schedule(start) });
        }
        case '/bff/setting/account/v2': return json({ parental_control_enabled: !!fake.pin });
        case '/bff/setting/passcode/verify/v2': {
          const key = `-----BEGIN RSA PRIVATE KEY-----\n${KEY.privateKey.replace(/(.{64})/g, '$1\n')}\n-----END RSA PRIVATE KEY-----\n`;
          const pin = crypto.privateDecrypt({ key, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, Buffer.from(JSON.parse(Buffer.concat(parts).toString()).passcode, 'base64')).toString();
          return pin === fake.pin ? json({ status: true }) : json({ message: 'wrong' }, 403);
        }
        case '/bff/setting/devices': return json({ devices: fake.devices });
        case '/bff/search/items/v2': {
          const text = (q.get('text_search') || '').toLowerCase(), shows = q.get('item_type') === 'TVShow';
          const titles = TITLES.filter((s) => s.toLowerCase().indexOf(text) >= 0).map((s) => ({ id: 's' + TITLES.indexOf(s), name: s, entity_type: 'Series', station_ids: ['1002', '1004'] }));
          return json({ movies: shows ? [] : [{ id: 'rent', name: text, entity_type: 'Program', station_ids: [] }], tv_shows: shows ? titles : [] });
        }
        case '/bff/details/bookmarks/v3': return json({ bookmarks: fake.bookmarks });
        case '/bff/details/bookmarks/CATCHUP/v3': {
          if (req.method !== 'PUT') return json({}, 405);
          const b = JSON.parse(Buffer.concat(parts).toString()) as { id: string; time_seconds: number; runtime_seconds: number };
          if (b.time_seconds > b.runtime_seconds) return json({ message: 'Time seconds should not be greater than Run time seconds' }, 400);
          fake.bookmarks = fake.bookmarks.filter((x) => x.id !== b.id).concat({ ...b, bookmark_type: 'Catchup', title: 'Félbehagyott műsor' });
          return json({ status: true });
        }
        case '/bff/delete/bookmarks/v2': {
          const gone = (JSON.parse(Buffer.concat(parts).toString()) as { bookmarks: { id: string }[] }).bookmarks.map((x) => x.id);
          fake.bookmarks = fake.bookmarks.filter((x) => gone.indexOf(String(x.id)) < 0);
          return json({});
        }
        case '/v1/client/registrations': fake.seen.registrations++; return amp({});
        case '/v1/client/roll': {
          if (fake.refuse) return json({ result: 'failure', response: { code: '3097', message: 'refused' } });
          const roll = JSON.parse(Buffer.concat(parts).toString()).roll as { isLive: boolean };
          fake.seen.rolls.push(roll);
          return void setTimeout(() => {
            fake.seen.open.push(q.get('sessionId')!);
            amp({ cdns: { cdn: [{ base_uri: fake.url + '/angel-one/' }] }, manifest_uri: '/dash.mpd?c=' + q.get('mediaId') + (roll.isLive ? '' : '&whole=1') + '&device=mgr_live_dash_sd_reach_wv3_v2&start=LIVE&end=END', package_type: 'DASH', beacon_interval: 240 });
          }, fake.slowRoll);
        }
        case '/v1/client/beacons':
          fake.seen.beacons++;
          if (JSON.parse(Buffer.concat(parts).toString()).beacon.complete) fake.seen.open = fake.seen.open.filter((s) => s !== q.get('sessionId'));
          return amp({});
        case '/v1/client/get-widevine-license': return res.end(Buffer.concat([Buffer.from('licence:'), Buffer.concat(parts)]));
        case '/media/moved': res.writeHead(302, { Location: '/media/segment?x=1' }); return res.end();
        case '/media/segment':
          fake.seen.range = req.headers.range;
          res.writeHead(req.headers.range ? 206 : 200, { 'Content-Type': 'video/mp4' });
          return res.end('segment' + u.search);
        default: {
          const device = path.match(/^\/bff\/setting\/devices\/(.+)$/);
          if (device && req.method === 'DELETE') { fake.devices = fake.devices.filter((d) => d.id !== device[1]); return json({}); }
          const series = path.match(/^\/bff\/details\/series\/s(\d)\/actions\/v2$/);
          if (series) {
            // Yesterday, now and tomorrow, on channels 2 and 4; station 5 is not in the subscription.
            const start = Math.floor(Date.now() / HOUR) * HOUR, at = (t: number) => new Date(t).toISOString().replace('.000', '');
            const one = (station: number, days: number, flags: string[]) => ({ program_id: 'p', name: TITLES[Number(series[1])], station_id: station, start_utc: at(start + days * 24 * HOUR), end_utc: at(start + (days * 24 + 1) * HOUR), content_flags: flags });
            return json({ actions: { catchup_schedules: [one(1002, -1, ['ct']), one(1002, -2, [])], schedules: [one(1002, 1, []), one(1004, 0, []), one(5, 1, [])] } });
          }
          // Channel 4 has no Full HD.
          if (q.get('c') === 'm4' && /AndroidSTB/.test(q.get('device') || '')) { res.writeHead(403); return res.end(); }
          // Channel 6 has advertising from minute 20 to 26 of every hour: a minute each of the same four spots, in changing order. Its pieces hold nothing but the sizes of their frames.
          if (q.get('c') === 'm6' && path === '/angel-one/dash.mpd') {
            const first = Math.floor(Date.parse(q.get('start')!) / 4000), count = Math.ceil((Date.parse(q.get('end')!) - first * 4000) / 4000);
            return res.end(`<MPD type="static"><Period><AdaptationSet contentType="video"><SegmentTemplate timescale="10000000" media="piece/$Bandwidth$/$Time$"><SegmentTimeline><S t="${first * 4}0000000" d="40000000" r="${count - 1}"/></SegmentTimeline></SegmentTemplate><Representation bandwidth="7800000"/><Representation bandwidth="400000"/></AdaptationSet></Period></MPD>`);
          }
          const piece = path.match(/^\/angel-one\/piece\/400000\/(\d+)$/);
          if (piece) {
            const n = Number(piece[1]!.slice(0, -7)) / 4, inHour = n % 900, digest = (of: string) => crypto.createHash('md5').update(of).digest()[0]!,
              shown = inHour >= 300 && inHour < 390 ? `spot ${digest(`${Math.floor(n / 900)} ${Math.floor(inHour / 15)}`) % 4} ${inHour % 15}` : String(n), box = Buffer.alloc(16 + 400);
            // One or two scene cuts, at places that only depend on what is shown.
            const chance = (k: number) => digest(shown + '|' + k), cut = [2 + chance(1) % 40, 50 + chance(2) % 100];
            box.writeUInt32BE(box.length, 0);
            box.write('trun', 4);
            box.writeUInt32BE(0x200, 8);
            box.writeUInt32BE(100, 12);
            for (let i = 0; i < 100; i++) box.writeUInt32BE(cut.indexOf(i) >= 0 || i % 25 === 0 ? 12000 : 1500, 16 + i * 4);
            fake.seen.pieces++;
            return res.end(box);
          }
          if (fake.demo && path === '/angel-one/dash.mpd') return void streamFile('dash.mpd').then((d) => res.end(demoLong(d.toString(), q.has('whole') ? 60 : 1)));
          // Channel 1 has subtitles as RTL sends them: a picture as large as the screen for each. Here one, a white bar, for the whole minute.
          if (q.get('c') === 'm1' && path === '/angel-one/dash.mpd') return void streamFile('dash.mpd').then((d) => res.end(d.toString().replace('</Period>',
            '<AdaptationSet contentType="subtitle" mimeType="application/ttml+xml" lang="hun"><Representation id="pictures" bandwidth="100"><BaseURL>pictures.ttml</BaseURL></Representation></AdaptationSet></Period>')));
          if (path === '/angel-one/pictures.ttml') {
            res.writeHead(200, { 'Content-Type': 'application/ttml+xml' });
            return void setTimeout(() => res.end(`<?xml version="1.0" encoding="utf-8"?><tt xmlns="http://www.w3.org/ns/ttml" xmlns:smpte="http://www.smpte-ra.org/schemas/2052-1/2010/smpte-tt" xmlns:tts="http://www.w3.org/ns/ttml#styling" xml:lang=""><head><metadata><smpte:image xml:id="S0" imageType="PNG" encoding="Base64">${BAR}</smpte:image></metadata><layout><region xml:id="imageRegion" tts:origin="0% 0%" tts:extent="100% 100%"></region></layout></head><body><div region="imageRegion" xml:id="img_S0" smpte:backgroundImage="#S0" begin="00:00:00.000" end="00:01:00.000"></div></body></tt>`), 1500); // long enough to be seen waiting
          }
          if (path.indexOf('/angel-one/') === 0) return sendStream(path.slice(11), req, res);
          const logo = path.match(/^\/logo\/(\d+)\.svg$/);
          if (!logo) { res.writeHead(404); return res.end(); }
          res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
          if (fake.demo) return res.end(demoLogo(Number(logo[1])));
          return res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect width="200" height="120" rx="24" fill="hsl(${Number(logo[1]) * 47 % 360},55%,45%)"/></svg>`);
        }
      }
    });
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => {
    fake.url = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
    ok(fake);
  }));
}
