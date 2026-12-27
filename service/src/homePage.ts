// The page that the TV opens on the home network, for a phone or computer: to log in, or to export and import settings.
// It is there only while its screen shows, and does nothing without the code from that screen.
import * as crypto from 'crypto';
import * as http from 'http';
import * as os from 'os';
import { URL } from 'url';
import { HomePage } from '../../shared/api';
import { Log } from './log';

export const HOME_PORT = 47913;
const TRIES = 10;

const STYLE = `:root{--bg:#fff;--fg:#1b1a1f;--field:#f3f1f4;--bad:#b3261e}
@media(prefers-color-scheme:dark){:root{--bg:#131217;--fg:#f4f2f5;--field:#25232b;--bad:#ff8a80}}
body{font:17px/1.5 system-ui,sans-serif;max-width:34em;margin:1.5em auto;padding:0 1em;background:var(--bg);color:var(--fg)}
a.b,button{display:block;box-sizing:border-box;width:100%;padding:.9em;border:0;border-radius:.6em;background:#e20074;color:#fff;font:inherit;font-weight:600;text-align:center;text-decoration:none}
textarea,input{box-sizing:border-box;width:100%;font:inherit;padding:.6em;margin:.3em 0 1em;background:var(--field);color:var(--fg);border:1px solid #8886;border-radius:.6em}
textarea{height:7em}label.b{cursor:pointer}label.b input{position:absolute;opacity:0;width:1px;height:1px;padding:0}li{margin:1em 0}.e{color:var(--bad)}`;

export const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function lanAddress(): string {
  const nets = os.networkInterfaces();
  const all = Object.keys(nets).reduce<os.NetworkInterfaceInfo[]>((l, k) => l.concat(nets[k] || []), [])
    // Node 18.0 to 18.3 gave the family as a number.
    .filter((n) => String(n.family).slice(-1) === '4' && !n.internal);
  const home = all.filter((n) => /^(192\.168|10|172)\./.test(n.address))[0] || all[0];
  return home ? home.address : '127.0.0.1';
}

export type Verdict = 'right' | 'wrong' | 'locked';
export interface Visit {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  route: string;
  url: URL;
  lang: 'hu' | 'en';
  /** The code in the address, as after scanning it. */
  code: Verdict | 'none';
  /** Compares a code with the one on the TV; the wrong ones are counted. */
  check(code: string): Verdict;
  /** Answers with a page. */
  out(status: number, title: string, body: string): void;
}
export interface Home {
  /** Opens the page of this name, or gives the one that is open already. Another one closes. */
  open(name: string, answer: (v: Visit) => Promise<void> | void): Promise<HomePage>;
  close(): void;
}

export function createHomePage(log: Log, port: number): Home {
  let now: { name: string; server: http.Server; info: Promise<HomePage> } | null = null;

  function close(): void {
    const old = now;
    now = null;
    // One that is still opening closes once it is open.
    if (old) old.info.then(() => old.server.close(), () => undefined);
  }

  function open(name: string, answer: (v: Visit) => Promise<void> | void): Promise<HomePage> {
    const code = String(100000 + crypto.randomBytes(4).readUInt32BE(0) % 900000);
    let tries = 0;
    const check = (given: string): Verdict => (tries >= TRIES ? 'locked' : given === code ? 'right' : (tries++, 'wrong'));

    const server = http.createServer((req, res) => {
      const lang = /^\s*hu/i.test(req.headers['accept-language'] || 'hu') ? 'hu' : 'en', url = new URL((req.url || '/').replace(/^\/+/, '/'), 'http://x');
      // Kept connections would outlive the page.
      res.setHeader('Connection', 'close');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      const out = (status: number, title: string, body: string) => {
        res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
          `<title>${title}</title><style>${STYLE}</style><h1>${title}</h1>${body}`);
      };
      const given = url.searchParams.get('c');
      Promise.resolve().then(() => answer({ req, res, route: req.method + ' ' + url.pathname, url, lang, code: given === null ? 'none' : check(given), check, out })).catch((e: Error) => {
        log(`${name} page: ${e.message}`);
        if (!res.headersSent) { res.writeHead(500); res.end('Error'); }
      });
    });
    const info = new Promise<HomePage>((ok, no) => {
      server.on('error', no);
      server.listen(port, '0.0.0.0', () => {
        const address = `http://${lanAddress()}:${port}/`;
        log(`${name} page open at ${address}`);
        ok({ address, code, qr: `${address}?c=${code}` });
      });
    });
    const mine = now = { name, server, info };
    info.catch(() => { if (now === mine) now = null; });
    return info;
  }

  return {
    close,
    open(name, answer) {
      if (now && now.name === name) return now.info;
      const old = now;
      close();
      // Two at once cannot have the port.
      return old ? old.info.then(() => undefined, () => undefined).then(() => (now && now.name === name ? now.info : open(name, answer))) : open(name, answer);
    },
  };
}
