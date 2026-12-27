// The TV GO engine: puts the parts together and serves the app on 127.0.0.1.
import * as http from 'http';
import * as path from 'path';
import { URLSearchParams } from 'url';
import { Failure, PlayRequest, PORT, Status } from '../../shared/api';
import { createAccount } from './account';
import { createBreaks } from './breaks';
import { createChannels } from './channels';
import { createGuide } from './guide';
import { createHttp } from './http';
import { createLog } from './log';
import { createLogin } from './login';
import { createHomePage, HOME_PORT } from './homePage';
import { createLoginPage } from './loginPage';
import { AMP, createPlayback } from './playback';
import { createPositions, SavedPosition } from './positions';
import { createProxy } from './proxy';
import { readBody, send } from './respond';
import { createSearch } from './search';
import { openStore } from './state';
import { BASE, createTelekom } from './telekom';
import { createTransfer } from './transfer';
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
  /** What every address has to begin with, so that other programs and pages on the TV are kept out. */
  key?: string;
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
  const telekom = createTelekom(net, store, log, base);
  const login = createLogin(net, store, log, telekom, () => channels.forget());
  const channels = createChannels(login, log, path.join(path.dirname(o.stateFile), 'channels.json'));
  const guide = createGuide(login, channels, log, path.join(path.dirname(o.stateFile), 'guide'));
  const playback = createPlayback(net, store, log, login, channels, base, o.amp || AMP);
  const account = createAccount(login, telekom), search = createSearch(login, channels, guide, log);
  const breaks = createBreaks(net, log, path.join(path.dirname(o.stateFile), 'cuts'), playback.address);
  const positions = createPositions(login, channels);
  const home = createHomePage(log, o.loginPort || HOME_PORT);
  const loginPage = createLoginPage(login, log, home), transfer = createTransfer(home);
  const media = createProxy(net, log, base, o.key ? '/' + o.key : '');

  async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = (req.url || '').split('?')[0]!, route = req.method + ' ' + url;
    if (req.method === 'OPTIONS') return send(res, 204, '');
    if (route.indexOf('GET /p/') === 0) return media(req, res);
    const ok = (v: unknown) => send(res, 200, JSON.stringify(v));
    const query = new URLSearchParams((req.url || '').split('?')[1] || '');
    const body = async () => (await readBody(req)).toString('utf8');
    switch (route) {
      case 'GET /api/status': {
        const status: Status = { loggedIn: login.loggedIn(), loginFailed: login.failed(), version: VERSION, node: process.version };
        return ok(status);
      }
      case 'POST /api/begin-login': return ok({ address: await login.begin() });
      case 'POST /api/finish-login': await login.finish((JSON.parse(await body()) as { address: string }).address); return ok({});
      case 'GET /api/login-page': return ok(await loginPage.open());
      case 'POST /api/transfer': return ok(await transfer.open((JSON.parse(await body()) as { file: string }).file));
      case 'GET /api/transfer': return ok({ file: transfer.sent() });
      case 'POST /api/close-transfer': transfer.close(); return ok({});
      case 'GET /api/channels':
        return ok((await channels.list()).map(({ mediaId, stationId, ...shown }) => shown));
      case 'GET /api/guide': return ok(await guide.between(Number(query.get('from')), Number(query.get('to'))));
      case 'GET /api/plot': return ok({ plot: await guide.plot(query.get('channel') || '', Number(query.get('start'))) });
      case 'POST /api/favourite': {
        const { id, on } = JSON.parse(await body()) as { id: string; on: boolean };
        await channels.setFavourite(id, on);
        return ok({});
      }
      case 'POST /api/move': {
        const { id, before } = JSON.parse(await body()) as { id: string; before: string | null };
        await channels.move(id, before);
        return ok({});
      }
      case 'GET /api/troubles': return ok(log.troubles());
      case 'POST /api/log': log('app: ' + (await body()).slice(0, 1000)); return ok({});
      case 'POST /api/play': breaks.rest(); return ok(await playback.play(JSON.parse(await body()) as PlayRequest));
      case 'GET /api/search': return ok(await search.find(query.get('text') || ''));
      case 'GET /api/episodes': return ok(await search.episodes((query.get('series') || '').split(',').filter(Boolean)));
      case 'GET /api/breaks': return ok(await breaks.find(query.get('channel') || '', { start: Number(query.get('start')), end: Number(query.get('end')) }, Number(query.get('from'))));
      case 'GET /api/devices': return ok(await account.devices());
      case 'POST /api/remove-device': await account.removeDevice((JSON.parse(await body()) as { id: string }).id); return ok({});
      case 'GET /api/parental': return ok({ pin: await account.hasPin() });
      case 'POST /api/pin': return ok({ right: await account.checkPin((JSON.parse(await body()) as { pin: string }).pin) });
      case 'POST /api/logout': await playback.stop(); await login.logout(); return ok({});
      case 'GET /api/positions': return ok(await positions.list());
      case 'POST /api/position': await positions.save(JSON.parse(await body()) as SavedPosition); return ok({});
      case 'POST /api/forget': await positions.forget((JSON.parse(await body()) as { id: string }).id); return ok({});
      case 'POST /api/stop': breaks.rest(); await playback.stop(); return ok({});
      case 'GET /api/ahead': return ok(await playback.ahead(query.get('id') || ''));
      case 'POST /api/license': return send(res, 200, await playback.licence(await readBody(req), query.has('turn') ? Number(query.get('turn')) : undefined), 'application/octet-stream');
      default: return send(res, 404, '{}');
    }
  }

  const server = http.createServer((req, res) => {
    if (o.key) {
      const start = '/' + o.key + '/';
      if ((req.url || '').indexOf(start) !== 0) return send(res, 403, '{}');
      req.url = req.url!.slice(start.length - 1);
    }
    handle(req, res).catch((e: Error) => {
      log((req.url || '').split('?')[0] + ': ' + e.message);
      if (res.headersSent) return;
      const known = e instanceof EngineError ? e : null;
      const failure: Failure = { error: e.message, code: known ? known.code : 'internal', needLogin: !!known && known.needLogin };
      send(res, known && known.code === 'licence' ? 403 : 500, JSON.stringify(failure));
    });
  });

  const stop = () => { home.close(); breaks.rest(); return playback.stop(); };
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
