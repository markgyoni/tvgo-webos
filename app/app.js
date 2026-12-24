'use strict';
var BASE = 'http://127.0.0.1:47810';
var $ = function (id) { return document.getElementById(id); };
var video = $('video'), player = null, channels = [], sel = 0, playing = -1, starts = 0, bridge = null, typed = '', typedTimer, bannerTimer, messageTimer;

function show(id, on) { $(id).classList.toggle('hidden', !on); }
function visible(id) { return !$(id).classList.contains('hidden'); }
function log(m) { console.log(m); fetch(BASE + '/api/log', { method: 'POST', body: String(m) }).catch(function () {}); }
function message(text) { $('message').textContent = text; show('message', !!text); clearTimeout(messageTimer); messageTimer = setTimeout(function () { show('message', false); }, 12000); }
function api(path, body) {
  return fetch(BASE + path, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }).then(function (r) {
    return r.json().then(function (d) { if (!r.ok) throw Object.assign(new Error(d.error || 'HTTP ' + r.status), d); return d; });
  });
}

function startService() {
  return new Promise(function (ok, no) {
    if (!window.PalmServiceBridge) return ok(); // in a computer's browser: the service is started by hand
    bridge = new PalmServiceBridge(); // kept: the service runs while this subscription lives
    bridge.onservicecallback = function (s) { var d = JSON.parse(s); if (d.returnValue) ok(); else no(new Error(d.errorText || s)); };
    bridge.call('luna://dev.markgyoni.tvgo.service/start', '{"subscribe":true}');
  });
}

function toProxy(uri) {
  if (uri.indexOf(BASE) === 0) return uri;
  var u = new URL(uri);
  return BASE + '/p/' + u.protocol.slice(0, -1) + '/' + u.host + u.pathname + u.search;
}
function initPlayer() {
  shaka.polyfill.installAll();
  player = new shaka.Player();
  return player.attach(video).then(function () {
    player.configure({
      drm: { servers: { 'com.widevine.alpha': BASE + '/api/license' }, parseInbandPsshEnabled: true, retryParameters: { maxAttempts: 1 } },
      preferredAudio: [{ language: 'hu' }],
      streaming: { bufferingGoal: 20, rebufferingGoal: 2 },
    });
    var T = shaka.net.NetworkingEngine.RequestType;
    player.getNetworkingEngine().registerRequestFilter(function (type, req) {
      if (type === T.MANIFEST || type === T.SEGMENT) req.uris = req.uris.map(toProxy);
    });
    player.addEventListener('error', function (e) { failed(e.detail); });
  });
}
function failed(e) {
  if (e && e.code === 7000) return; // interrupted by the next channel
  var data = '';
  try { data = JSON.stringify(e.data).slice(0, 500); } catch (x) { /* not printable */ }
  log('PLAYER ERROR ' + (e.code || '') + ' ' + e.message + ' ' + data);
  message('Playback error ' + (e.code || '') + ': ' + (e.code >= 6000 && e.code < 7000 ? 'DRM ' : '') + String(e.message).slice(0, 200));
  if (e.needLogin) showLogin();
}

function play(i) {
  var ch = channels[i], my = ++starts, began = Date.now();
  playing = sel = i;
  localStorage.setItem('last', ch.id);
  show('message', false);
  banner(ch, '…');
  player.unload().then(function () { if (my === starts) return api('/api/play', { id: ch.id }); }).then(function (s) {
    if (my !== starts || !s) return;
    return player.load(s.manifest, null, 'application/dash+xml').then(function () {
      if (my !== starts) return;
      return Promise.resolve(video.play()).then(function () {
        var t = player.getVariantTracks().filter(function (x) { return x.active; })[0] || {};
        var info = (t.width || '?') + '×' + (t.height || '?');
        banner(ch, info);
        log('PLAYING ' + ch.name + ' ' + info + ' ' + t.videoCodec + '/' + t.audioCodec + ' after ' + (Date.now() - began) + ' ms');
      });
    });
  }).catch(function (e) { if (my === starts) failed(e); });
}
function banner(ch, info) {
  $('bname').textContent = ch.number + '  ' + ch.name; $('binfo').textContent = info; $('blogo').src = ch.logo; show('banner', true);
  clearTimeout(bannerTimer); bannerTimer = setTimeout(function () { show('banner', false); }, 5000);
}

function buildList() {
  $('rows').textContent = '';
  channels.forEach(function (c, i) {
    var row = document.createElement('div'), n = document.createElement('span'), img = document.createElement('img'), t = document.createElement('span');
    row.className = 'row'; n.className = 'n'; n.textContent = c.number; t.textContent = c.name; img.src = c.logo;
    row.appendChild(n); row.appendChild(img); row.appendChild(t);
    row.onclick = function () { play(i); show('list', false); };
    row.onmouseover = function () { mark(i, true); };
    $('rows').appendChild(row);
  });
}
function mark(i, still) {
  var rows = $('rows').children;
  if (rows[sel]) rows[sel].classList.remove('sel');
  sel = (i + channels.length) % channels.length;
  rows[sel].classList.add('sel');
  if (!still) $('rows').style.top = -Math.max(0, Math.min(sel * 90 - 495, channels.length * 90 - 1080)) + 'px';
}
function openList() { mark(playing >= 0 ? playing : sel); show('list', true); }

function digit(d) {
  typed += d; message(typed); clearTimeout(typedTimer);
  typedTimer = setTimeout(function () {
    var i = channels.findIndex(function (c) { return c.number === Number(typed); });
    typed = ''; show('message', false);
    if (i >= 0) { show('list', false); play(i); }
  }, 1500);
}
document.addEventListener('keydown', function (e) {
  if (!channels.length) { if (e.keyCode === 461) window.close(); return; }
  var k = e.keyCode, list = visible('list');
  if (k >= 48 && k <= 57) return digit(String(k - 48));
  if (k === 33) return play((playing + 1) % channels.length);
  if (k === 34) return play((playing - 1 + channels.length) % channels.length);
  if (k === 38 || k === 40) { if (list) mark(sel + (k === 38 ? -1 : 1)); else openList(); }
  else if (k === 13) { if (list) { show('list', false); if (sel !== playing) play(sel); } else openList(); }
  else if (k === 37) openList();
  else if (k === 461 || k === 27) { if (list && playing >= 0) show('list', false); else if (list) window.close(); else openList(); }
});
// In the background: free the stream slot; on return, start again.
document.addEventListener('visibilitychange', function () {
  if (playing < 0) return;
  if (document.hidden) { starts++; player.unload(); api('/api/stop', {}).catch(function () {}); } else play(playing);
});

function showLogin() {
  show('login', true);
  api('/api/login-page').then(function (p) {
    $('address').textContent = p.address; $('code').textContent = p.code;
    var q = qrcode(0, 'M'); q.addData(p.qr); q.make(); $('qr').innerHTML = q.createImgTag(8, 16);
  }).catch(function (e) { message(e.message); });
  var timer = setInterval(function () {
    api('/api/status').then(function (s) { if (s.loggedIn) return api('/api/channels').then(function () { clearInterval(timer); show('login', false); begin(); }); }).catch(function () {});
  }, 2000);
}
function begin() {
  return api('/api/status').then(function (s) {
    if (!s.loggedIn) return showLogin();
    return api('/api/channels').then(function (l) {
      channels = l; buildList();
      if (!l.length) return message('No channels');
      var last = l.findIndex(function (c) { return c.id === localStorage.getItem('last'); });
      if (last >= 0) play(last); else openList();
    });
  }).catch(function (e) { log(e.message); if (e.needLogin) showLogin(); else message(e.message); });
}
startService().then(initPlayer).then(function () {
  return navigator.requestMediaKeySystemAccess('com.widevine.alpha', [{ initDataTypes: ['cenc'], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.64001f"' }] }])
    .then(function (a) { log('Widevine present: ' + navigator.userAgent); return a; }, function (e) { log('NO WIDEVINE: ' + e.message); });
}).then(begin).catch(function (e) { message(String(e.message || e)); });
