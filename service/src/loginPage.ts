import * as crypto from 'crypto';
import * as http from 'http';
import * as os from 'os';
import { URL, URLSearchParams } from 'url';
import { LoginPage } from '../../shared/api';
import { Log } from './log';
import { Login } from './login';
import { readBody } from './respond';
import { EngineError, ErrorCode } from './util';

/** Open on the home network only while the login screen shows. */
export const LOGIN_PORT = 47913;
const TRIES = 10;

const hu = {
  title: 'Bejelentkezés a TV-n',
  step1: 'Jelentkezz be a Telekom-fiókoddal',
  step2: 'Egy egyszerű szöveges oldalra jutsz. Másold ki a teljes <b>webcímét</b> a címsorból, ne az oldal szövegét.',
  step3: 'Gyere vissza ide, és illeszd be:',
  code: 'A TV-n látható kód:',
  send: 'Küldés a TV-re',
  done: '<b>Kész.</b> Bezárhatod ezt az oldalt, a TV magától folytatja.',
  wrongCode: 'Nem ez a kód látható a TV-n.',
  locked: 'Túl sok hibás kód. Indítsd újra az alkalmazást a TV-n.',
  badAddress: 'Ebben a szövegben nincs bejelentkezés. A teljes webcímet másold ki.',
  loginExpired: 'Ez a bejelentkezés lejárt, vagy már felhasználták. Kezdd újra az 1. lépéstől.',
  network: 'A TV nem éri el a Telekomot. Próbáld újra.',
  other: 'A Telekom hibát jelzett. Próbáld újra.',
};
const en: typeof hu = {
  title: 'Log in on the TV',
  step1: 'Log in with your Telekom account',
  step2: 'You end up on a plain text page. Copy its whole <b>web address</b> from the address bar, not the text.',
  step3: 'Come back here and paste it:',
  code: 'Code shown on the TV:',
  send: 'Send to the TV',
  done: '<b>Done.</b> You can close this page; the TV carries on by itself.',
  wrongCode: 'That is not the code on the TV.',
  locked: 'Too many wrong codes. Restart the app on the TV.',
  badAddress: 'No login found in that text. Copy the whole web address.',
  loginExpired: 'That login has expired or was already used. Start again from step 1.',
  network: 'The TV cannot reach Telekom. Try again.',
  other: 'Telekom reported an error. Try again.',
};
export const texts = { hu, en };

const STYLE = `:root{--bg:#fff;--fg:#1b1a1f;--field:#f3f1f4;--bad:#b3261e}
@media(prefers-color-scheme:dark){:root{--bg:#131217;--fg:#f4f2f5;--field:#25232b;--bad:#ff8a80}}
body{font:17px/1.5 system-ui,sans-serif;max-width:34em;margin:1.5em auto;padding:0 1em;background:var(--bg);color:var(--fg)}
a.b,button{display:block;box-sizing:border-box;width:100%;padding:.9em;border:0;border-radius:.6em;background:#ff7a4d;color:#1b0f0a;font:inherit;font-weight:600;text-align:center;text-decoration:none}
textarea,input{box-sizing:border-box;width:100%;font:inherit;padding:.6em;margin:.3em 0 1em;background:var(--field);color:var(--fg);border:1px solid #8886;border-radius:.6em}
textarea{height:7em}li{margin:1em 0}.e{color:var(--bad)}`;

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function lanAddress(): string {
  const nets = os.networkInterfaces();
  const all = Object.keys(nets).reduce<os.NetworkInterfaceInfo[]>((l, k) => l.concat(nets[k] || []), [])
    // Node 18.0 to 18.3 gave the family as a number.
    .filter((n) => String(n.family).slice(-1) === '4' && !n.internal);
  const home = all.filter((n) => /^(192\.168|10|172)\./.test(n.address))[0] || all[0];
  return home ? home.address : '127.0.0.1';
}

export interface LoginServer { open(): Promise<LoginPage>; close(): void }

export function createLoginPage(login: Login, log: Log, port: number): LoginServer {
  let page: { server: http.Server; info: LoginPage } | null = null;
  let opening: Promise<LoginPage> | null = null;

  function close(): void {
    if (page) page.server.close();
    page = null;
  }

  function open(): Promise<LoginPage> {
    const code = String(100000 + crypto.randomBytes(4).readUInt32BE(0) % 900000);
    let tries = 0;

    async function answer(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
      const lang = /^\s*hu/i.test(req.headers['accept-language'] || 'hu') ? 'hu' : 'en', t = texts[lang];
      const u = new URL(req.url || '/', 'http://x');
      const out = (status: number, body: string) => {
        res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
        res.end(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
          `<title>${t.title}</title><style>${STYLE}</style><h1>${t.title}</h1>${body}`);
      };
      const form = async (problem = '') => `<p class="e" role="alert">${problem}</p><ol>` +
        `<li><a class="b" target="_blank" rel="noreferrer" href="${escape(await login.url())}">${t.step1}</a></li><li>${t.step2}</li>` +
        `<li><form method="post" action="/login"><label>${t.step3}<textarea name="address" required autocomplete="off"></textarea></label>` +
        `<label>${t.code}<input name="code" required inputmode="numeric" autocomplete="off" value="${u.searchParams.get('c') === code ? code : ''}"></label>` +
        `<button>${t.send}</button></form></li></ol>`;

      if (req.method === 'GET' && u.pathname === '/') return out(200, await form());
      if (req.method !== 'POST' || u.pathname !== '/login') return out(404, '');
      const f = new URLSearchParams((await readBody(req)).toString('utf8'));
      if (tries >= TRIES) return out(403, t.locked);
      if (f.get('code') !== code) { tries++; return out(403, await form(t.wrongCode)); }
      try { await login.accept(f.get('address') || ''); } catch (e) {
        log('login: ' + (e as Error).message);
        const why: ErrorCode = e instanceof EngineError ? e.code : 'internal';
        return out(400, await form(why === 'badAddress' || why === 'loginExpired' || why === 'network' ? t[why] : t.other));
      }
      out(200, `<p>${t.done}</p>`);
      close();
    }

    const server = http.createServer((req, res) => {
      answer(req, res).catch((e: Error) => {
        log('login page: ' + e.message);
        if (!res.headersSent) { res.writeHead(500); res.end('Error'); }
      });
    });
    return new Promise((ok, no) => {
      server.on('error', no);
      server.listen(port, '0.0.0.0', () => {
        const address = `http://${lanAddress()}:${port}/`;
        page = { server, info: { address, code, qr: `${address}?c=${code}` } };
        log('login page open at ' + address);
        ok(page.info);
      });
    });
  }

  return {
    close,
    open() {
      if (page) return Promise.resolve(page.info);
      if (!opening) opening = open().then((i) => { opening = null; return i; }, (e) => { opening = null; throw e; });
      return opening;
    },
  };
}
