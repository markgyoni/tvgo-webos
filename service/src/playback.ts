import { URLSearchParams } from 'url';
import { PlayRequest, Stream } from '../../shared/api';
import { Channels } from './channels';
import { Http } from './http';
import { Log } from './log';
import { Login } from './login';
import { Session, Store } from './state';
import { EngineError, HOUR, iso, sha256, uuid } from './util';

export const AMP = 'https://ottapp-appgw-amp-a.proda.dtp.tv3cloud.com/';
const OWNER = 'hu001';
const PROFILE = { model: 'Desktop', osVersion: '10', vendorName: 'Microsoft', osName: 'HTML5', wvLevel: 'L3' };
// Telekom's error numbers.
const VPN = 7027, NOT_SUBSCRIBED = 3097, DEVICE_GONE = 3008, NOT_IN_ARCHIVE = 2401, NO_LONGER_IN_ARCHIVE = 2425, TOO_MANY = 2413;

// The web client's streams stop at 720p; this device class gets 1080p. It wants a window with real ends.
const FULL_HD = 'AndroidSTB_wv1', REWIND = 15 * 60 * 1000, HORIZON = 6 * HOUR;
const DEVICE_CLASS = /(mgr_live_dash_[a-z]+_)[A-Za-z0-9]+_wv\d+/;

/** The Full HD version of a manifest's address, if it names a device class at all. */
export function askFullHd(manifest: string, now: number, programme?: PlayRequest['programme']): Stream['fullHd'] {
  const at = manifest.indexOf('?'), q = new URLSearchParams(manifest.slice(at + 1)), device = q.get('device') || '';
  if (at < 0 || !DEVICE_CLASS.test(device)) return undefined;
  const over = !!programme && programme.end <= now, until = now + HORIZON;
  q.set('device', device.replace(DEVICE_CLASS, '$1' + FULL_HD));
  q.set('start', iso(programme ? programme.start : now - REWIND));
  q.set('end', iso(over ? programme!.end : until));
  return { manifest: manifest.slice(0, at + 1) + q.toString().replace(/%3A/g, ':'), until: over ? null : until };
}

interface Roll { cdns?: { cdn?: { base_uri: string } | { base_uri: string }[] }; manifest_uri?: string; package_type?: string; beacon_interval?: number | string }

export interface Playback {
  play(request: PlayRequest): Promise<Stream>;
  /** What opening a channel will most likely answer, from another channel's address. It opens nothing. */
  ahead(id: string): Promise<Stream | null>;
  /** Where a programme's pieces are, without opening it; null if that is not known. */
  address(id: string, programme: { start: number; end: number }): Promise<string | null>;
  stop(): Promise<void>;
  /** Waits for the channel to be open, so it may be asked for at the same time. */
  licence(challenge: Buffer, turn?: number): Promise<Buffer>;
}

export function createPlayback(http: Http, store: Store, log: Log, login: Login, channels: Channels, base: string, ampBase: string): Playback {
  const st = store.data;
  let current: Session | null = null;
  let beat: NodeJS.Timeout | null = null;

  async function headers(channelId: string): Promise<Record<string, string>> {
    return {
      AuthorizationToken: await login.token(), AzukiIMC: 'IMC7.5.0_XX_Dx.x.x_Sx', 'Content-Type': 'text/plain', Origin: base, Referer: base + '/',
      DeviceProfile: Buffer.from(JSON.stringify(Object.assign({}, PROFILE, { deviceUUID: st.device_uuid }))).toString('base64'),
      ApplicationToken: channelId,
    };
  }
  async function amp<T>(path: string, params: Record<string, string>, body: unknown, channelId: string): Promise<T> {
    const r = await http.request('POST', ampBase + path + '?' + new URLSearchParams(params), { headers: await headers(channelId), body: JSON.stringify(body) });
    let d: { result?: string; response?: { code?: string | number; message?: string } };
    try { d = JSON.parse(r.text()); } catch (e) { throw new EngineError('telekom', `${path}: HTTP ${r.status} ${r.text().slice(0, 200)}`, { status: r.status }); }
    if (d.result !== 'success') {
      const e = d.response || {}, number = Number(e.code);
      throw new EngineError(number === VPN ? 'vpn' : number === NOT_SUBSCRIBED ? 'notSubscribed' : number === NOT_IN_ARCHIVE || number === NO_LONGER_IN_ARCHIVE ? 'notInArchive' : 'telekom', `${path}: code ${e.code} ${e.message}`, { number });
    }
    return (d.response || {}) as T;
  }

  async function register(channelId: string): Promise<void> {
    const mark = sha256(await login.token());
    if (st.registered === mark) return;
    await amp('/v1/client/registrations', { ownerUid: OWNER }, {}, channelId);
    st.registered = mark;
    store.save();
  }
  function beacon(s: Session, complete: boolean): Promise<unknown> {
    return amp('/v1/client/beacons', { mediaId: s.mediaId, ownerUid: OWNER, sessionId: s.sessionId },
      { beacon: { isLive: true, complete, inhome: 'yes' } }, s.channelId);
  }
  /** Completes every session on record: an open one counts against the account's stream limit. */
  async function closeSessions(): Promise<void> {
    if (beat) clearInterval(beat);
    beat = null;
    current = null;
    const old = (st.sessions || []).slice();
    await Promise.all(old.map(async (s) => {
      try { await beacon(s, true); } catch (e) { log('closing a session: ' + (e as Error).message); }
      st.sessions = (st.sessions || []).filter((x) => x.sessionId !== s.sessionId);
    }));
    if (old.length) store.save();
  }

  async function open({ id, programme }: PlayRequest): Promise<Stream> {
    const ch = await channels.one(id);
    // At the same time as the new one opens, to save a round trip.
    const closing = closeSessions();
    try { await register(id); } catch (e) { await closing; throw e; }
    const s: Session = { channelId: id, mediaId: ch.mediaId, sessionId: uuid() };
    const params = { mediaId: s.mediaId, ownerUid: OWNER, sessionId: s.sessionId, enablelowlatency: 'false' };
    // A finished programme comes from the archive; one that is still on is the live stream with an earlier start.
    const over = !!programme && programme.end <= Date.now();
    const body = { roll: over ? { isLive: false, rightsMode: 'VOD_STREAMING', startTime: iso(programme!.start), inhome: 'yes' } : { isLive: true, rightsMode: 'LIVE', inhome: 'yes' } };
    let r: Roll;
    try { r = await amp<Roll>('/v1/client/roll', params, body, id); } catch (e) {
      await closing;
      if (!(e instanceof EngineError) || (e.number !== DEVICE_GONE && e.number !== TOO_MANY)) throw e;
      if (e.number === DEVICE_GONE) {
        await login.account(true); // the device was dropped from the account
        await register(id);
      }
      r = await amp<Roll>('/v1/client/roll', params, body, id);
    }
    st.sessions = (st.sessions || []).concat(s);
    store.save();
    const cdns = (r.cdns || {}).cdn || [], cdn = Array.isArray(cdns) ? cdns[0] : cdns;
    if (!cdn || !r.manifest_uri) throw new EngineError('telekom', 'No manifest in the answer');
    current = s;
    beat = setInterval(() => { beacon(s, false).catch((e: Error) => log('beacon: ' + e.message)); }, (Number(r.beacon_interval) || 240) * 1000);
    let manifest = cdn.base_uri.replace(/\/+$/, '') + '/' + r.manifest_uri.replace(/^\/+/, '');
    const type = String(r.package_type || 'dash').toLowerCase();
    if (!programme && manifest.indexOf(ch.mediaId) > 0) st.live = { manifest: manifest.replace(ch.mediaId, '{id}'), type };
    if (programme && !over) manifest = manifest.replace('start=LIVE', 'start=' + iso(programme.start));
    log(`playing ${ch.name}${programme ? ' from ' + iso(programme.start) : ''} (${type}) ${manifest.split('?')[0]}`);
    return { manifest, type, fullHd: askFullHd(manifest, Date.now(), programme) };
  }

  // One start or stop at a time, however fast the zapping: a stop during a start would leave its session open.
  let queue: Promise<unknown> = Promise.resolve(), asked = 0;
  let last: { turn?: number; opening: Promise<void> } | null = null;
  function inTurn<T>(job: () => Promise<T>): Promise<T> {
    const p = queue.then(job);
    queue = p.catch(() => undefined);
    return p;
  }

  return {
    play(request) {
      const mine = ++asked;
      const opening = inTurn(() => {
        // While zapping, only the last one matters.
        if (mine !== asked) throw new EngineError('overtaken', 'Another channel was asked for');
        return open(request);
      });
      last = { turn: request.turn, opening: opening.then(() => undefined) };
      last.opening.catch(() => undefined);
      return opening;
    },
    async ahead(id) {
      if (!st.live) return null;
      const ch = await channels.one(id);
      const manifest = st.live.manifest.replace('{id}', () => ch.mediaId);
      return { manifest, type: st.live.type, fullHd: askFullHd(manifest, Date.now()) };
    },
    async address(id, programme) {
      if (!st.live) return null;
      const full = askFullHd(st.live.manifest.replace('{id}', (await channels.one(id)).mediaId), Date.now(), programme);
      return full ? full.manifest : null;
    },
    stop: () => inTurn(closeSessions),
    async licence(challenge, turn) {
      if (turn !== undefined) {
        // The two requests travel side by side, so this one may even come first.
        for (let i = 0; i < 100 && (!last || (last.turn || 0) < turn); i++) await new Promise((ok) => setTimeout(ok, 10));
        if (!last || last.turn !== turn) throw new EngineError('overtaken', 'Another channel was asked for');
        await last.opening;
        if (last.turn !== turn) throw new EngineError('overtaken', 'Another channel was asked for');
      }
      const s = current;
      if (!s) throw new EngineError('noStream', 'No stream is open');
      const q = new URLSearchParams({ mediaId: s.mediaId, ownerUid: OWNER, sessionId: s.sessionId, enablelowlatency: 'false' });
      const r = await http.request('POST', ampBase + '/v1/client/get-widevine-license?' + q, { headers: await headers(s.channelId), body: challenge });
      const what = challenge.length < 10 ? 'service certificate' : 'licence';
      if (r.status !== 200) {
        const m = r.text().match(/<code>(\d+)<\/code>[\s\S]*?<message>([^<]*)/);
        const why = m ? m[1] + ' ' + m[2] : r.text().slice(0, 200);
        log(`${what} REFUSED: HTTP ${r.status} ${why} (challenge ${challenge.length} B)`);
        throw new EngineError('licence', 'Licence refused: ' + why, { status: r.status });
      }
      log(`${what} OK: ${challenge.length} B -> ${r.body.length} B`);
      return r.body;
    },
  };
}
