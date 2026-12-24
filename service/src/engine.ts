// The TV GO engine: puts the parts together and serves the app on 127.0.0.1.
import * as http from 'http';
import { Failure, PORT, Status } from '../../shared/api';
import { createChannels } from './channels';
import { createHttp } from './http';
import { createLog } from './log';
import { createLogin } from './login';
import { createLoginPage, LOGIN_PORT } from './loginPage';
import { AMP, createPlayback } from './playback';
import { createProxy } from './proxy';
import { readBody, send } from './respond';
import { openStore } from './state';
import { BASE, createTelekom } from './telekom';
import { EngineError } from './util';

declare const VERSION: string;

export interface Options {
  stateFile: string;
  certs: string;
  logFile?: string;
  print?: boolean;
  /** Other addresses for Telekom's servers, for the tests. */
  base?: string;
  amp?: string;
  port?: number;
  loginPort?: number;
}
export interface Engine {
  start(done: (error: Error | null) => void): void;
  /** Frees the stream slot and closes the login page. */
  stop(): Promise<void>;
  /** Closes everything, for the tests. */
  end(): Promise<void>;
  loginUrl(): Promise<string>;
}

export function createEngine(o: Options): Engine {
  const base = o.base || BASE;
  const log = createLog(o.logFile, o.print);
  const store = openStore(o.stateFile);
  const net = createHttp(o.certs);
  const login = createLogin(net, store, log, createTelekom(net, store, log, base), () => channels.forget());
  const channels = createChannels(login, log);
  const playback = createPlayback(net, store, log, login, channels, base, o.amp || AMP);
  const page = createLoginPage(login, log, o.loginPort || LOGIN_PORT);
  const media = createProxy(net, log, base);

  async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = (req.url || '').split('?')[0]!, route = req.method + ' ' + url;
    if (req.method === 'OPTIONS') return send(res, 204, '');
    if (route.indexOf('GET /p/') === 0) return media(req, res);
    const ok = (v: unknown) => send(res, 200, JSON.stringify(v));
    const body = async () => (await readBody(req)).toString('utf8');
    switch (route) {
      case 'GET /api/status': {
        const status: Status = { loggedIn: login.loggedIn(), version: VERSION, node: process.version };
        return ok(status);
      }
      case 'GET /api/login-page': return ok(await page.open());
      case 'GET /api/channels':
        return ok((await channels.list()).map(({ id, name, number, logo, radio, adult }) => ({ id, name, number, logo, radio, adult })));
      case 'POST /api/log': log('app: ' + (await body()).slice(0, 1000)); return ok({});
      case 'POST /api/play': return ok(await playback.play((JSON.parse(await body()) as { id: string }).id));
      case 'POST /api/stop': await playback.stop(); return ok({});
      case 'POST /api/license': return send(res, 200, await playback.licence(await readBody(req)), 'application/octet-stream');
      default: return send(res, 404, '{}');
    }
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((e: Error) => {
      log((req.url || '').split('?')[0] + ': ' + e.message);
      if (res.headersSent) return;
      const known = e instanceof EngineError ? e : null;
      const failure: Failure = { error: e.message, code: known ? known.code : 'internal', needLogin: !!known && known.needLogin };
      send(res, known && known.code === 'licence' ? 403 : 500, JSON.stringify(failure));
    });
  });

  const stop = () => { page.close(); return playback.stop(); };
  return {
    start(done) {
      if (server.listening) return done(null);
      const failed = (e: Error) => done(e);
      server.once('error', failed);
      server.listen(o.port || PORT, '127.0.0.1', () => {
        server.removeListener('error', failed);
        log(`service ${VERSION} on, node ${process.version}`);
        done(null);
      });
    },
    stop,
    async end() { await stop(); server.close(); },
    loginUrl: () => login.url(),
  };
}
