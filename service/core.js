'use strict';
// Telekom TV GO engine: login, channel list, stream sessions, Widevine licence and media proxy.
// The provider protocol is ported from plugin.video.simplego (GPL-3.0-or-later, (C) 2026 lmipsum).
// Runs on the TV's Node 8: no optional chaining, no global URL, no tls.rootCertificates.
const http = require('http');
const https = require('https');
const tls = require('tls');
const zlib = require('zlib');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { URL, URLSearchParams } = require('url');

const PORT = 47810;        // app <-> service, this TV only
const LOGIN_PORT = 47913;  // login page on the home network, open only while the login screen shows
const BASE = 'https://player.telekomtvgo.hu';
const AMP = 'https://ottapp-appgw-amp-a.proda.dtp.tv3cloud.com/';
const OWNER = 'hu001';
const CHROME = '141';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + CHROME + '.0.0.0 Safari/537.36';
const CONSTS = ['BFF_BASE_URL', 'NATCO_KEY', 'CMS_CONFIGURATION_API_KEY', 'APP_VERSION'];
const DAY = 24 * 3600 * 1000;
const PROFILE = { model: 'Desktop', osVersion: '10', vendorName: 'Microsoft', osName: 'HTML5', wvLevel: 'L3' };

function uuid() {
  const b = crypto.randomBytes(16);
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  return b.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}
function fail(message, extra) { return Object.assign(new Error(message), extra || {}); }

// Default roots plus the intermediate certificates the player's host leaves out.
function makeAgent() {
  const ctx = tls.createSecureContext();
  const dir = path.join(__dirname, 'certs');
  fs.readdirSync(dir).filter((f) => /\.crt$/.test(f)).forEach((f) => {
    fs.readFileSync(path.join(dir, f), 'utf8').match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g)
      .forEach((pem) => ctx.context.addCACert(pem));
  });
  return new https.Agent({ keepAlive: true, maxSockets: 16, secureContext: ctx });
}

function create(o) {
  const agent = makeAgent();
  const plainAgent = new http.Agent({ keepAlive: true, maxSockets: 16 });
  let st = {};
  try { st = JSON.parse(fs.readFileSync(o.stateFile, 'utf8')); } catch (e) { /* first start */ }
  function save() { fs.writeFileSync(o.stateFile, JSON.stringify(st), { mode: 0o600 }); }
  const lines = [];
  function log(m) {
    // Tokens must never reach the log.
    const line = new Date().toISOString() + ' ' + String(m).replace(/((?:access|refresh)_token=)[^&\s]+/g, '$1***').replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '***');
    lines.push(line); if (lines.length > 400) lines.shift();
    if (o.logFile) try { fs.writeFileSync(o.logFile, lines.join('\n') + '\n', { mode: 0o600 }); } catch (e) { /* log only */ }
    if (o.console) console.log(line);
  }

  function request(method, url, opt) {
    opt = opt || {};
    return new Promise((ok, no) => {
      const u = new URL(url);
      const headers = Object.assign({ 'User-Agent': UA, 'Accept-Encoding': 'gzip' }, opt.headers || {});
      if (opt.body != null) headers['Content-Length'] = Buffer.byteLength(opt.body);
      const req = https.request({ method, hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search, headers, agent }, (r) => {
        const parts = [];
        r.on('data', (c) => parts.push(c));
        r.on('error', no);
        r.on('end', () => {
          let body = Buffer.concat(parts);
          try { if (r.headers['content-encoding'] === 'gzip' && body.length) body = zlib.gunzipSync(body); } catch (e) { return no(e); }
          ok({ status: r.statusCode, headers: r.headers, body, text: () => body.toString('utf8') });
        });
      });
      req.setTimeout(20000, () => req.destroy ? req.destroy(new Error('timeout')) : req.abort());
      req.on('error', (e) => no(fail('Network error (' + u.hostname + '): ' + (e.code || e.message))));
      req.end(opt.body);
    });
  }

  // ---------- Telekom's web API ("bifrost") ----------
  async function bootstrap() {
    if (st.consts && st.device_id && Date.now() - st.config_at < DAY) return;
    const r = await request('GET', BASE + '/epg');
    if (r.status >= 400) throw fail('Startup page: HTTP ' + r.status);
    const cookies = {};
    (r.headers['set-cookie'] || []).forEach((l) => { const m = l.match(/^([^=]+)=([^;]*)/); if (m) cookies[m[1].trim()] = m[2]; });
    const m = r.text().match(/window\.APP_CONSTANTS\s*=\s*(\{[\s\S]*?\})\s*<\/script>/);
    const live = m ? JSON.parse(m[1]) : {};
    const consts = {};
    CONSTS.forEach((k) => { consts[k] = live[k] || (st.consts || {})[k]; if (!consts[k]) throw fail('Startup page has no ' + k); });
    st.consts = consts;
    st.device_id = st.device_id || cookies.deviceId || uuid();
    st.session_id = cookies.sessionId || st.session_id || uuid();
    st.device_uuid = st.device_uuid || uuid();
    st.config_at = Date.now();
    save();
    log('startup page OK, web client ' + consts.APP_VERSION);
  }

  function accountDetails(a) {
    const d = { accountType: a.account_type, userId: a.user_id, recordingEnabledDVR: a.is_recording_enabled, channelMapId: a.channelMap_id,
      rightsGroupIds: a.rightsGroup_ids, releaseSlot: a.release_slot, accountId: a.account_id };
    const vod = (a.managed_settings || {})['TVSOA-setting-VodEnabled'];
    if (vod) d.vodEnabled = vod;
    return JSON.stringify(d);
  }

  async function bff(p, flow, step, params, token, account) {
    await bootstrap();
    const c = st.consts, tracking = uuid(), at = String(Date.now());
    const h = {
      Accept: 'application/json, text/plain, */*', Origin: BASE, Referer: BASE + '/',
      app_key: c.CMS_CONFIGURATION_API_KEY, app_version: c.APP_VERSION, 'Device-Id': st.device_id, 'Device-Name': 'Windows - Chrome',
      'Device-Density': 'xhdpi', tenant: 'tv', 'X-User-Agent': 'web|web|Chrome-' + CHROME + '|' + c.APP_VERSION + '|1',
      'X-Call-Type': token ? 'AUTH_USER' : 'GUEST_USER', 'x-tv-flow': flow, 'x-tv-step': step,
      'x-request-session-id': st.session_id, 'x-request-tracking-id': tracking, 'x-call-time': at,
      'x-txn-id': crypto.createHash('sha256').update(tracking + st.session_id + st.device_id + at).digest('hex').slice(0, 32),
    };
    if (token) {
      h.bff_token = token;
      if (account) {
        h['X-Channel-Map-Id'] = String(account.channelMap_id || '');
        h['x-user-id'] = String(account.user_id || '');
        // Header values must be ASCII.
        h['x-account-details'] = accountDetails(account).replace(/[^\x20-\x7e]/g, (x) => '\\u' + ('000' + x.charCodeAt(0).toString(16)).slice(-4));
      }
    }
    const q = new URLSearchParams(Object.assign({ natco_key: c.NATCO_KEY, app_language: 'hu', natco_code: 'hu' }, params || {}));
    return request('GET', c.BFF_BASE_URL + p + '?' + q, { headers: h });
  }
  function answer(r, p) {
    if (r.status >= 400) throw fail(p + ': HTTP ' + r.status + ' ' + r.text().slice(0, 300), { status: r.status });
    return r.body.length ? JSON.parse(r.text()) : {};
  }

  // ---------- login ----------
  async function tenant() {
    if (!st.tenant || Date.now() - st.tenant_at > DAY) {
      st.tenant = answer(await bff('/tenant/config', 'START_UP', 'CONFIG', { is_sso_enabled: 'true' }), '/tenant/config');
      st.tenant_at = Date.now(); save();
    }
    return st.tenant;
  }
  async function loginUrl() {
    return (await tenant()).login_url.replace(/&amp;/g, '&').replace('${redirectUri}', encodeURIComponent(BASE + '/robots.txt'));
  }

  let renewing = null;
  function renew() {
    // One at a time: each refresh token works only once.
    if (!renewing) renewing = doRenew().then((v) => { renewing = null; return v; }, (e) => { renewing = null; throw e; });
    return renewing;
  }
  async function doRenew() {
    if (!st.refresh_token) throw fail('Not logged in', { needLogin: true });
    const slot = (st.account || {}).sts_slot || st.sts_slot || 'Green';
    const redirect = BASE + '/';
    let url = (await tenant()).refresh_login_url.replace(/&amp;/g, '&').replace('sts_slot', slot)
      .replace('${refreshToken}', st.refresh_token).replace('${redirectUri}', encodeURIComponent(redirect));
    for (let i = 0; i < 10; i++) {
      const r = await request('GET', url);
      if (!r.headers.location) {
        if (r.status >= 500) throw fail('Login server: HTTP ' + r.status);
        break;
      }
      const next = new URL(r.headers.location, url);
      url = next.href;
      const q = new URLSearchParams(next.search), f = new URLSearchParams(next.hash.slice(1));
      const get = (k) => f.get(k) || q.get(k);
      if (get('access_token')) {
        st.access_token = get('access_token');
        st.refresh_token = get('refresh_token') || st.refresh_token;
        st.access_expires = Date.now() + (Number(get('expires_in')) || 3600) * 1000;
        st.sts_slot = slot; save();
        log('access token renewed');
        return;
      }
    }
    log('refresh token refused, ended at ' + new URL(url).hostname);
    throw fail('The login has expired or was used elsewhere', { needLogin: true });
  }
  async function token() {
    if (!st.access_token || st.access_expires - 600000 < Date.now()) await renew();
    return st.access_token;
  }

  async function authed(p, flow, step, params, noReadd) {
    let r;
    for (let i = 0; i < 2; i++) {
      r = await bff(p, flow, step, params, await token(), st.account);
      if (r.status !== 401 || i) break;
      if (r.text().indexOf('device was removed') < 0) await renew();
      else if (!noReadd) await account(true);
      else break;
    }
    return answer(r, p);
  }
  async function account(fresh) {
    if (fresh || !st.account || Date.now() - st.account_at > DAY / 4) {
      delete st.account;
      st.account = await authed('/user/account', 'START_UP', 'GET_USER_ACCOUNT', { fresh_login: fresh ? 'true' : 'false' }, fresh);
      st.account_at = Date.now();
      if (fresh) delete st.registered;
      save();
    }
    return st.account;
  }
  async function login(text) {
    const s = String(text || '').trim();
    const m = s.match(/refresh_token=([^&#\s]+)/);
    const t = m ? decodeURIComponent(m[1]) : s;
    if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(t)) throw fail('No login found in that text. Copy the whole web address.');
    st.refresh_token = t; delete st.access_token; delete st.account; channelCache = null;
    try { await renew(); await account(true); } catch (e) { if (e.needLogin) { delete st.refresh_token; save(); } throw e; }
    log('logged in');
  }

  // ---------- channels ----------
  let channelCache = null;
  async function channels() {
    if (channelCache && Date.now() - channelCache.at < DAY / 2) return channelCache.list;
    const a = await account();
    const d = await authed('/epg/channel/subscriptions', 'EPG', 'SUBSCRIBED_CHANNELS', { channelMap_id: a.channelMap_id || '', includeVirtualChannels: 'false' });
    const colls = d.serviceCollection_service_map || {}, services = d.services_map || {};
    const list = [];
    (d.channels || []).forEach((c) => {
      const ids = ((colls[String(c.service_collection_id)] || {}).service_ids || []).map((s) => (services[s] || {}).media_id).filter(Boolean);
      if (c.type === 'synthetic' || !ids.length) return;
      list.push({ id: String(c.service_collection_id), name: c.title || '', number: c.channel_number || 9999, logo: c.channel_logo || '', mediaId: ids[0], radio: !!c.is_audio, adult: !!c.is_adult });
    });
    list.sort((x, y) => x.number - y.number);
    log(list.length + ' channels');
    channelCache = { at: Date.now(), list };
    return list;
  }

  // ---------- stream sessions ----------
  async function ampHeaders(channelId) {
    const h = {
      AuthorizationToken: await token(), AzukiIMC: 'IMC7.5.0_XX_Dx.x.x_Sx', 'Content-Type': 'text/plain', Origin: BASE, Referer: BASE + '/',
      DeviceProfile: Buffer.from(JSON.stringify(Object.assign({}, PROFILE, { deviceUUID: st.device_uuid }))).toString('base64'),
    };
    if (channelId) h.ApplicationToken = String(channelId);
    return h;
  }
  async function amp(p, params, body, channelId) {
    const r = await request('POST', AMP + p + '?' + new URLSearchParams(params), { headers: await ampHeaders(channelId), body: JSON.stringify(body) });
    let d;
    try { d = JSON.parse(r.text()); } catch (e) { throw fail(p + ': HTTP ' + r.status + ' ' + r.text().slice(0, 200)); }
    if (d.result !== 'success') {
      const e = d.response || {};
      throw fail(p + ': code ' + e.code + ' ' + e.message, { code: Number(e.code) });
    }
    return d.response || {};
  }
  async function register(channelId) {
    const mark = crypto.createHash('sha256').update(await token()).digest('hex');
    if (st.registered === mark) return;
    await amp('/v1/client/registrations', { ownerUid: OWNER }, {}, channelId);
    st.registered = mark; save();
  }
  function beacon(s, complete) {
    return amp('/v1/client/beacons', { mediaId: s.mediaId, ownerUid: OWNER, sessionId: s.sessionId },
      { beacon: { isLive: true, complete: !!complete, inhome: 'yes' } }, s.channelId);
  }
  // Completes every session on record: an open one counts against the account's stream limit.
  async function closeSessions() {
    const old = st.sessions || [];
    for (const s of old) {
      try { await beacon(s, true); } catch (e) { log('closing a session: ' + e.message); }
      st.sessions = (st.sessions || []).filter((x) => x.sessionId !== s.sessionId);
    }
    if (old.length) save();
  }

  let current = null;
  let beat = null;
  async function stopPlayback() {
    clearInterval(beat); beat = null; current = null;
    await closeSessions();
  }
  let queue = Promise.resolve();
  function play(id) { // one start at a time, however fast the zapping
    const p = queue.then(() => doPlay(id));
    queue = p.catch(() => {});
    return p;
  }
  async function doPlay(id) {
    const ch = (await channels()).filter((c) => c.id === id)[0];
    if (!ch) throw fail('Unknown channel');
    await stopPlayback();
    await register(id);
    const s = { channelId: id, mediaId: ch.mediaId, sessionId: uuid() };
    const params = { mediaId: s.mediaId, ownerUid: OWNER, sessionId: s.sessionId, enablelowlatency: 'false' };
    const body = { roll: { isLive: true, rightsMode: 'LIVE', inhome: 'yes' } };
    let r;
    try { r = await amp('/v1/client/roll', params, body, id); } catch (e) {
      if (e.code === 7027) throw fail('Telekom refuses this internet address (VPN?)');
      if (e.code === 3097) throw fail('Not in your subscription');
      if (e.code !== 3008) throw e;
      await account(true); await register(id); // the device was dropped from the account
      r = await amp('/v1/client/roll', params, body, id);
    }
    st.sessions = (st.sessions || []).concat(s); save();
    const cdn = [].concat((r.cdns || {}).cdn || [])[0];
    if (!cdn || !r.manifest_uri) throw fail('No manifest in the answer');
    current = s;
    beat = setInterval(() => beacon(s).catch((e) => log('beacon: ' + e.message)), (Number(r.beacon_interval) || 240) * 1000);
    const manifest = cdn.base_uri.replace(/\/+$/, '') + '/' + r.manifest_uri.replace(/^\/+/, '');
    log('playing ' + ch.name + ' (' + (r.package_type || 'dash') + ') ' + manifest.split('?')[0]);
    return { manifest, type: String(r.package_type || 'dash').toLowerCase() };
  }

  async function license(challenge) {
    const s = current;
    if (!s) throw fail('No stream is open');
    const q = new URLSearchParams({ mediaId: s.mediaId, ownerUid: OWNER, sessionId: s.sessionId, enablelowlatency: 'false' });
    const r = await request('POST', AMP + '/v1/client/get-widevine-license?' + q, { headers: await ampHeaders(s.channelId), body: challenge });
    const what = challenge.length < 10 ? 'service certificate' : 'licence';
    if (r.status !== 200) {
      const m = r.text().match(/<code>(\d+)<\/code>[\s\S]*?<message>([^<]*)/);
      const why = m ? m[1] + ' ' + m[2] : r.text().slice(0, 200);
      log(what + ' REFUSED: HTTP ' + r.status + ' ' + why + ' (challenge ' + challenge.length + ' B)');
      throw fail('Licence refused: ' + why, { http: 403 });
    }
    log(what + ' OK: ' + challenge.length + ' B -> ' + r.body.length + ' B');
    return r.body;
  }

  // ---------- login page for a phone or computer ----------
  let page = null;
  function lanAddress() {
    const nets = os.networkInterfaces();
    const all = Object.keys(nets).reduce((l, k) => l.concat(nets[k]), []).filter((n) => n.family === 'IPv4' && !n.internal);
    return (all.filter((n) => /^(192\.168|10|172)\./.test(n.address))[0] || all[0] || {}).address;
  }
  function html(body) {
    return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TV GO demo login</title>' +
      '<style>body{font:17px/1.5 sans-serif;max-width:34em;margin:1.5em auto;padding:0 1em}h1{color:#e20074}a.b,button{display:block;box-sizing:border-box;width:100%;padding:.9em;border:0;border-radius:.5em;background:#e20074;color:#fff;font-size:1em;text-align:center;text-decoration:none}textarea,input{box-sizing:border-box;width:100%;font-size:1em;padding:.5em;margin:.3em 0 1em}textarea{height:7em}li{margin:1em 0}.e{color:#c00}</style><h1>TV GO demo</h1>' + body;
  }
  function openLoginPage() {
    if (page) return Promise.resolve(page.info);
    const code = String(100000 + crypto.randomBytes(4).readUInt32BE(0) % 900000);
    let tries = 0;
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://x');
      const out = (status, body) => { res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); res.end(html(body)); };
      const form = async (err) => '<p class="e">' + (err || '') + '</p><ol><li><a class="b" target="_blank" rel="noreferrer" href="' +
        (await loginUrl()).replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '">Log in with your Telekom account</a></li>' +
        '<li>You end up on a plain text page. Copy its whole <b>web address</b> (from the address bar), not the text.</li>' +
        '<li>Come back here and paste it:<form method="post" action="/login"><textarea name="address" required autocomplete="off"></textarea>' +
        'Code shown on the TV:<input name="code" required inputmode="numeric" autocomplete="off" value="' + (u.searchParams.get('c') === code ? code : '') + '"><button>Send to the TV</button></form></li></ol>';
      (async () => {
        if (req.method === 'GET' && u.pathname === '/') return out(200, await form());
        if (req.method === 'POST' && u.pathname === '/login') {
          const f = new URLSearchParams((await readBody(req)).toString('utf8'));
          if (tries >= 10) return out(403, 'Too many wrong codes. Restart the app on the TV.');
          if (f.get('code') !== code) { tries++; return out(403, await form('That is not the code on the TV.')); }
          try { await login(f.get('address')); } catch (e) { log('login: ' + e.message); return out(400, await form(e.message.replace(/[<&]/g, ''))); }
          out(200, '<p><b>Done.</b> You can close this page; the TV carries on by itself.</p>');
          return closeLoginPage();
        }
        out(404, 'Not found');
      })().catch((e) => { log('login page: ' + e.message); if (!res.headersSent) out(500, e.message.replace(/[<&]/g, '')); });
    });
    return new Promise((ok, no) => {
      server.on('error', no);
      server.listen(LOGIN_PORT, '0.0.0.0', () => {
        const address = 'http://' + lanAddress() + ':' + LOGIN_PORT + '/';
        page = { server, info: { address, code, qr: address + '?c=' + code } };
        log('login page open at ' + address);
        ok(page.info);
      });
    });
  }
  function closeLoginPage() { if (page) { page.server.close(); page = null; } }

  // ---------- HTTP for the app ----------
  function readBody(req) {
    return new Promise((ok, no) => {
      const parts = []; let n = 0;
      req.on('data', (c) => { n += c.length; if (n > 1e6) { req.destroy(); return no(fail('Too long')); } parts.push(c); });
      req.on('end', () => ok(Buffer.concat(parts))); req.on('error', no);
    });
  }
  const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  function send(res, status, body, type) { res.writeHead(status, Object.assign({ 'Content-Type': type || 'application/json' }, CORS)); res.end(body); }

  // /p/<http|https>/<host>/<path>: manifests and segments from the CDN.
  function media(req, res) {
    const m = req.url.match(/^\/p\/(https?)\/([^/]+)(\/.*)$/);
    if (!m) return send(res, 400, '{}');
    const u = new URL(m[1] + '://' + m[2] + m[3]);
    const headers = { 'User-Agent': UA, Origin: BASE, Referer: BASE + '/' };
    if (req.headers.range) headers.Range = req.headers.range;
    const lib = m[1] === 'https' ? https : http;
    let gone = false;
    const go = (again) => {
      const up = lib.get({ hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search, headers, agent: m[1] === 'https' ? agent : plainAgent }, (r) => {
        if (r.statusCode >= 400) log('media HTTP ' + r.statusCode + ' ' + u.hostname + u.pathname);
        const h = Object.assign({ 'Access-Control-Expose-Headers': '*' }, CORS);
        ['content-type', 'content-length', 'content-range', 'content-encoding', 'date'].forEach((k) => { if (r.headers[k]) h[k] = r.headers[k]; });
        if (r.headers.location) { const l = new URL(r.headers.location, u); h.Location = '/p/' + l.protocol.slice(0, -1) + '/' + l.host + l.pathname + l.search; }
        res.writeHead(r.statusCode, h);
        r.on('error', () => res.destroy());
        r.pipe(res);
      });
      req.on('close', () => { gone = true; up.abort(); });
      up.setTimeout(20000, () => up.abort());
      up.on('error', (e) => {
        if (gone) return;
        if (again && !res.headersSent && e.code === 'ECONNRESET') return go(false);
        log('media: ' + u.hostname + ' ' + (e.code || e.message));
        if (!res.headersSent) send(res, 502, '{}'); else res.destroy();
      });
    };
    go(true);
  }

  async function handle(req, res) {
    const p = req.url.split('?')[0];
    if (req.method === 'OPTIONS') return send(res, 204, '');
    if (p.indexOf('/p/') === 0 && req.method === 'GET') return media(req, res);
    const ok = (v) => send(res, 200, JSON.stringify(v));
    if (p === '/api/status') return ok({ loggedIn: !!st.refresh_token });
    if (p === '/api/login-page') return ok(await openLoginPage());
    if (p === '/api/channels') return ok(await channels());
    if (p === '/api/log' && req.method === 'POST') { log('app: ' + (await readBody(req)).toString('utf8').slice(0, 1000)); return ok({}); }
    if (p === '/api/play' && req.method === 'POST') return ok(await play(JSON.parse((await readBody(req)).toString('utf8')).id));
    if (p === '/api/stop' && req.method === 'POST') { await stopPlayback(); return ok({}); }
    if (p === '/api/license' && req.method === 'POST') return send(res, 200, await license(await readBody(req)), 'application/octet-stream');
    send(res, 404, '{}');
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => {
      log(req.url.split('?')[0] + ': ' + e.message);
      if (!res.headersSent) send(res, e.http || 500, JSON.stringify({ error: e.message, needLogin: !!e.needLogin }));
    });
  });
  return {
    start(cb) {
      if (server.listening) return cb(null);
      server.once('error', cb);
      server.listen(PORT, '127.0.0.1', () => { log('service on, node ' + process.version); cb(null); });
    },
    stop() { closeLoginPage(); return stopPlayback(); },
    loginUrl, bootstrap, log,
  };
}

module.exports = { create, PORT };
