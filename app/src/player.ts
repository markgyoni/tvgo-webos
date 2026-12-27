import { createEffect, createRoot } from 'solid-js';
import shaka from 'shaka-player/dist/shaka-player.dash.js';
import type { Channel, Programme, Stream } from '../../shared/api';
import { api, ApiError, log, service } from './api';
import type { Text } from './i18n';
import type { Kind, Problem } from './recover';
import { createKeys, psshIn } from './keys';
import { firstPieces, simple } from './manifest';
import { audioOrder, best, codesOf, subtitleLanguage } from './languages';
import { audioWish, keysNote, preferred, subtitleSize, subtitleWish } from './settings';

const INTERRUPTED = 7000; // Shaka: the next channel was asked for
const RECOVERABLE = 1; // Shaka: it tries again by itself
const WIDEVINE = 'com.widevine.alpha';

/** An audio track or subtitle to choose from. */
export interface Track { id: string; language: string; description: boolean; channels: number; active: boolean }
export interface Tracks { audio: Track[]; subtitles: Track[] }
/** A programme to play instead of what is on, and the time in it to begin at. */
export interface Replay { programme: Programme; at: number }
/** What can be played, and where the picture is; as times of the broadcast. */
export interface Spot { from: number; to: number; at: number }
export interface Player {
  /** Resolves to the picture size, or null when another start or a stop overtook this one. */
  start(channel: Channel, replay: Replay | null): Promise<string | null>;
  stop(): void;
  /** Looks up what a channel's start will need. It opens nothing at Telekom. */
  prepare(channel: Channel): void;
  /** Picture size now, such as 1920×1080. */
  size(): string;
  /** When this stream has to be opened again, or null. */
  until(): number | null;
  /** null while nothing plays, or when the stream does not say. */
  spot(): Spot | null;
  seek(at: number): void;
  pause(): void;
  resume(): void;
  tracks(): Tracks;
  /** The tracks that the settings ask for and that are not played; undefined where all is well, or where the viewer has chosen on this channel. `afresh`: that choice no longer counts. */
  wished(afresh?: 'audio' | 'subtitles'): { audio?: Track; subtitles?: Track };
  /** `byViewer`: not to be changed again by the settings while this channel is on. Resolves once it is heard, or when it no longer matters. */
  chooseAudio(id: string, byViewer: boolean): Promise<void>;
  /** null turns subtitles off. Resolves once they are there. */
  chooseSubtitles(id: string | null, byViewer: boolean): Promise<void>;
}
export interface PlayerEvents { failed(p: Problem): void; tracksChanged(): void; ended(): void }

const API_PROBLEMS: Record<string, [Text, Kind]> = {
  notLoggedIn: ['errorNotLoggedIn', 'final'], loginExpired: ['errorLoginExpired', 'final'], network: ['errorNetwork', 'network'],
  vpn: ['errorVpn', 'final'], notSubscribed: ['errorNotSubscribed', 'final'], unknownChannel: ['errorUnknownChannel', 'final'], notInArchive: ['errorArchive', 'final'],
  licence: ['errorLicence', 'passing'], service: ['errorService', 'passing'],
};

/** Turns any failure into a text the viewer can understand, and says whether trying again can help. */
export function explain(e: unknown): Problem {
  if (e instanceof ApiError) {
    const [text, kind] = API_PROBLEMS[e.code] || ['errorTelekom', 'passing'];
    return { text, kind, needLogin: e.needLogin };
  }
  const number = Number((e as { code?: unknown } | null)?.code);
  if (!number) return { text: 'errorPlayback', kind: 'passing' };
  const code = String(number);
  if (number === 6007) return { text: 'errorLicence', kind: 'passing', code };
  if (number >= 6000 && number < 7000) return { text: 'errorDrm', kind: 'passing', code };
  // The CDN also answers with an error for a moment when a stream restarts.
  if (number >= 1000 && number < 2000) return { text: 'errorNetwork', kind: 'network', code };
  return { text: 'errorPlayback', kind: 'passing', code };
}

/** Media goes through the service, which adds the headers and certificates that Telekom's servers need. */
export function proxied(uri: string): string {
  if (uri.indexOf(service()) === 0) return uri;
  const u = new URL(uri);
  return `${service()}/p/${u.protocol.slice(0, -1)}/${u.host}${u.pathname}${u.search}`;
}

function report(e: unknown, what = 'PLAYER ERROR'): void {
  const { code, message, data } = (e || {}) as { code?: unknown; message?: string; data?: unknown };
  let more = '';
  try { more = JSON.stringify(data)?.slice(0, 500) || ''; } catch (x) { /* not printable */ }
  log(`${what} ${code || ''} ${message} ${more}`);
}

type AudioTrack = shaka.extern.AudioTrack;
const audioId = (a: AudioTrack) => [a.language, a.roles.join(), a.channelsCount, a.label].join('|');
const described = (t: { roles: string[] }) => t.roles.some((r) => /descri/.test(r));

const TRACK_LATEST = 15000; // a new track that has not come by then is not waited for
const KEY_FRESH = 10 * 60000, KNOWN_FRESH = 5 * 60000;
/** Two addresses of the same stream: only the window's ends may differ. */
export function sameStream(a: string, b: string): boolean {
  const bare = (s: string) => s.replace(/([?&])(start|end)=[^&]*/g, '$1');
  return bare(a) === bare(b);
}

/** `captions` lies over the video; subtitles are drawn in it, as many channels send them as pictures, which a video element cannot show. */
export async function createPlayer(video: HTMLVideoElement, captions: HTMLElement, events: PlayerEvents): Promise<Player> {
  shaka.polyfill.installAll();
  const player = new shaka.Player();
  player.setVideoContainer(captions);
  await player.attach(video);
  player.configure({
    streaming: { bufferingGoal: 20, rebufferingGoal: 1 },
    // Telekom has nothing above 1080p so far. Pictures larger than that come in HEVC, which Shaka would otherwise leave out where there is H.264 too.
    preferredVideo: [{ codec: 'hvc1' }, { codec: 'hev1' }],
  });
  const { MANIFEST, SEGMENT } = shaka.net.NetworkingEngine.RequestType;
  player.getNetworkingEngine()!.registerRequestFilter((type: number, request: { uris: string[] }) => {
    if (type === MANIFEST || type === SEGMENT) request.uris = request.uris.map(proxied);
  });
  // For subtitles sent as text; style.css sizes the pictures.
  createRoot(() => createEffect(() => { player.configure({ textDisplayer: { fontScaleFactor: { small: .75, normal: 1, large: 1.35 }[subtitleSize()] } }); }));
  let starts = 0;
  const epoch = Date.now(); // the service outlives a reload of the app, so its counting must go on
  // Trouble with the protection. It belongs to the current start, and that has to say so itself while it is still going on.
  let broken: ((e: unknown) => void) | null = null;
  const keys = createKeys(video, {
    licence: api.licence,
    failed(e, drm) {
      report(e, 'licence:');
      const what = drm ? Object.assign(new Error((e as Error).message), { code: 6001 }) : e;
      if (broken) broken(what); else events.failed(explain(what));
    },
  });
  const psshs = new Map<string, { at: number; pssh: Promise<string | null> }>();
  /** The key that a track's first piece names. */
  const psshOf = (piece: string): Promise<string | null> => {
    const have = psshs.get(piece);
    if (have && Date.now() - have.at < KEY_FRESH) return have.pssh;
    const pssh = fetch(piece).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('HTTP ' + r.status)))).then((d) => psshIn(new Uint8Array(d)))
      .catch(() => { psshs.delete(piece); return null; }); // it is found again when the piece itself is played
    psshs.delete(piece);
    psshs.set(piece, { at: Date.now(), pssh });
    if (psshs.size > 200) psshs.delete(psshs.keys().next().value!);
    return pssh;
  };
  // The stream being started or played: its manifest, and where its pieces are. What still comes from the one before is not looked at.
  let address = '', folder = '';
  /** The keys that a stream needed last time. */
  const lastKeys = new Map<string, { at: number; psshs: Set<string> }>();
  // Without the service's key, which is another one each time.
  const bare = (uri: string) => uri.split('?')[0]!.replace(service(), '');
  try {
    // The channel that played last is likely to be the first one now.
    const [stream, ...known] = JSON.parse(keysNote.get() || '[]') as string[];
    if (stream) lastKeys.set(stream, { at: Date.now(), psshs: new Set(known) });
  } catch (e) { /* it is only faster with them */ }
  function remember(stream: string, pssh: string): void {
    const have = lastKeys.get(stream);
    if (have && Date.now() - have.at < KEY_FRESH) have.psshs.add(pssh); else lastKeys.set(stream, { at: Date.now(), psshs: new Set([pssh]) });
  }
  /** From here on this is the stream. Its keys are asked for now if they are known. */
  function expect(manifest: string): void {
    const next = bare(proxied(manifest));
    if (address === next) return;
    address = next;
    folder = '';
    const have = lastKeys.get(next);
    if (have && Date.now() - have.at < KEY_FRESH) have.psshs.forEach((pssh) => keys.need(pssh));
  }
  player.getNetworkingEngine()!.registerResponseFilter((type: number, response: { data: ArrayBuffer | ArrayBufferView; uri: string; originalUri: string }) => {
    if (type === MANIFEST) {
      const xml = new TextDecoder().decode(response.data), mine = address;
      if (!folder && bare(response.originalUri) === mine) {
        folder = bare(response.uri).replace(/[^/]*$/, '');
        firstPieces(xml, response.uri).forEach((piece) => { void psshOf(piece).then((pssh) => { if (!pssh || mine !== address) return; remember(mine, pssh); keys.need(pssh); }); });
      }
      response.data = new TextEncoder().encode(simple(xml)).buffer as ArrayBuffer;
    } else if (type === SEGMENT && folder && bare(response.uri).indexOf(folder) === 0) {
      // A programme's key may change on the way.
      const pssh = psshIn(response.data instanceof ArrayBuffer ? new Uint8Array(response.data) : new Uint8Array(response.data.buffer, response.data.byteOffset, response.data.byteLength));
      if (pssh) keys.need(pssh);
    }
  });
  player.addEventListener('error', (e: unknown) => {
    const { detail } = e as { detail: { severity?: number; code?: number } };
    if (detail.code === INTERRUPTED) return;
    if (detail.severity === RECOVERABLE) return report(detail, 'player goes on after');
    keys.distrust();
    report(detail);
    events.failed(explain(detail));
  });
  ['trackschanged', 'audiotrackschanged', 'textchanged', 'variantchanged', 'adaptation'].forEach((name) => player.addEventListener(name, events.tracksChanged));

  navigator.requestMediaKeySystemAccess(WIDEVINE, [{ initDataTypes: ['cenc'], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.64001f"' }] }])
    .then(() => log('Widevine present: ' + navigator.userAgent), (e: Error) => log('NO WIDEVINE: ' + e.message));

  video.addEventListener('ended', () => events.ended());

  const known = new Map<string, { at: number; stream: Promise<Stream | null> }>();
  /** Where a channel's stream will be, unless Telekom changes it. */
  const ahead = (id: string): Promise<Stream | null> => {
    const have = known.get(id);
    if (have && Date.now() - have.at < KNOWN_FRESH) return have.stream;
    const stream = api.ahead(id).then((s) => { if (!s) known.delete(id); return s; }, () => { known.delete(id); return null; });
    known.set(id, { at: Date.now(), stream });
    return stream;
  };

  // A chosen track, until its first piece for what is on now has come.
  const awaited: Partial<Record<'audio' | 'text', () => void>> = {};
  const forget = () => { awaited.audio?.(); awaited.text?.(); };
  /** false: another choice or another stream came first, or nothing came at all. */
  function arrival(type: 'audio' | 'text'): Promise<boolean> {
    awaited[type]?.();
    return new Promise((ok) => {
      const done = (came: boolean) => { clearTimeout(timer); player.removeEventListener('segmentappended', look); delete awaited[type]; ok(came); };
      // A piece of the old track that was still on its way belongs to the buffer's end, so it does not reach back to now.
      const look = (e: unknown) => { const p = e as { contentType: string; start: number; end: number }; if (p.contentType === type && p.start <= video.currentTime + .1 && p.end > video.currentTime) done(true); };
      const timer = setTimeout(() => done(false), TRACK_LATEST);
      player.addEventListener('segmentappended', look);
      awaited[type] = () => done(false);
    });
  }
  /** The TV has seconds of the old sound in its decoder, and plays them to the end. Going to where it is already makes it drop them. */
  const flush = (): Promise<void> => new Promise((ok) => {
    const done = () => { clearTimeout(timer); video.removeEventListener('seeked', done); ok(); }, timer = setTimeout(done, 5000);
    video.addEventListener('seeked', done);
    video.currentTime = video.currentTime;
  });

  /** What the viewer has chosen on this channel: that stays, also when its stream is opened again. */
  let own: { channel: string; audio?: string; subtitles?: string | null } = { channel: '' };
  const order = () => (own.audio ? [own.audio, 'hu'] : audioOrder(audioWish(), preferred.audio.get()));
  const caption = () => (own.subtitles !== undefined ? own.subtitles : subtitleLanguage(subtitleWish(), preferred.subtitles.get()));

  let playing: Replay | null = null;
  /** The time of the broadcast at the stream's zero. */
  const zero = (): number | null => {
    if (player.isLive()) return player.getPresentationStartTimeAsDate()?.getTime() ?? null;
    return playing ? playing.programme.start - player.seekRange().start * 1000 : null;
  };

  const textTracks = () => player.getTextTracks().map((x) => Object.assign(x, { description: false }));

  function listed(): Tracks {
    const audio = new Map<string, Track>();
    player.getAudioTracks().forEach((a) => {
      const id = audioId(a), known = audio.get(id);
      if (!known || a.active) audio.set(id, { id, language: a.language, description: described(a), channels: a.channelsCount || 2, active: a.active });
    });
    return {
      audio: Array.from(audio.values()),
      subtitles: player.getTextTracks().map((x) => ({ id: String(x.id), language: x.language, description: false, channels: 0, active: x.active })),
    };
  }

  let until: number | null = null;
  const refused = new Set<string>(); // channels without Full HD, until the app is opened again
  const size = () => { const v = player.getVariantTracks().find((x) => x.active); return v && v.width ? `${v.width}×${v.height}` : ''; };
  // A finished programme is a recording, counted from its beginning; one that is still on is live, and counted by the clock.
  const load = (manifest: string | shaka.media.PreloadManager) => player.load(manifest,
    !playing ? null : playing.programme.end <= Date.now() ? (playing.at - playing.programme.start) / 1000 : new Date(playing.at), 'application/dash+xml');
  return {
    async start(channel, replay) {
      forget();
      if (own.channel !== channel.id) own = { channel: channel.id };
      const mine = ++starts, began = Date.now(), overtaken = () => mine !== starts;
      let early: { manifest: string; preload: Promise<shaka.media.PreloadManager | null> } | null = null;
      const drop = () => { const e = early; early = null; if (e) e.preload.then((p) => p && p.destroy(), () => undefined); };
      try {
        // All at once: the old stream goes, Telekom opens the new one, and what the new one needs is on its way.
        const unloading = player.unload();
        // Trouble with the licence ends an attempt like any other.
        const attempt = (): Promise<never> => {
          address = '';
          keys.begin(epoch + mine, unloading);
          const trouble = new Promise<never>((_, no) => { broken = no; });
          trouble.catch(() => undefined);
          return trouble;
        };
        let trouble = attempt();
        const opening = api.play({ id: channel.id, turn: epoch + mine, programme: replay ? { start: replay.programme.start, end: replay.programme.end } : undefined });
        opening.catch(() => undefined); // looked at below
        unloading.catch(() => undefined);
        player.configure({
          preferredAudio: codesOf(order()).map((language) => ({ language })),
        });
        const guess = replay ? null : await ahead(channel.id);
        if (overtaken()) return null;
        const likely = guess && (!refused.has(channel.id) && guess.fullHd ? guess.fullHd.manifest : guess.manifest);
        if (likely) {
          expect(likely);
          const preload = player.preload(likely, null, 'application/dash+xml');
          preload.catch(() => undefined);
          early = { manifest: likely, preload };
        }
        const [stream] = await Promise.all([opening, unloading]);
        if (overtaken()) { drop(); return null; }
        until = null;
        playing = replay;
        /** The stream that is on its way already, if it is this one. */
        const ready = async (manifest: string): Promise<string | shaka.media.PreloadManager> => {
          const e = early;
          if (!e || !sameStream(e.manifest, manifest)) { drop(); return manifest; }
          early = null;
          try { return await e.preload || manifest; } catch (x) { return manifest; }
        };
        let full = !refused.has(channel.id) ? stream.fullHd : undefined;
        if (full) {
          try {
            expect(full.manifest);
            await Promise.race([trouble, ready(full.manifest).then(load)]);
            until = full.until;
          } catch (e) {
            if (overtaken()) return null;
            report(e, 'no Full HD:');
            // With the network down, the usual stream fails too, and says nothing about this one.
            if (explain(e).kind !== 'network' || (e as { code?: number }).code === 1001) refused.add(channel.id);
            full = undefined;
            trouble = attempt();
          }
        }
        if (!full) expect(stream.manifest);
        if (!full) await Promise.race([trouble, ready(stream.manifest).then(load)]);
        if (overtaken()) return null;
        const subtitles = caption();
        player.selectTextTrack((subtitles && best(textTracks(), [subtitles])) || null);
        await Promise.race([trouble, video.play()]);
        if (mine === starts) broken = null;
        const used = lastKeys.get(address);
        if (used && !replay) keysNote.set(JSON.stringify([address, ...Array.from(used.psshs)]));
        const track = player.getVariantTracks().find((x) => x.active);
        log(`PLAYING ${channel.name}${replay ? ' from the archive' : ''} ${size()} of ${Math.max(0, ...player.getVariantTracks().map((x) => x.height || 0))}p ${track?.videoCodec}/${track?.audioCodec} after ${Date.now() - began} ms, ${Math.round(performance.now())} ms after the app opened`);
        return overtaken() ? null : size();
      } catch (e) {
        drop();
        // What was known may be the reason: look it all up again.
        known.delete(channel.id);
        psshs.clear();
        lastKeys.clear();
        if (!overtaken()) keys.distrust();
        if (mine === starts) broken = null;
        if (overtaken() || (e as { code?: unknown }).code === INTERRUPTED) return null;
        report(e);
        throw e;
      }
    },
    stop() {
      forget();
      starts++;
      broken = null;
      address = folder = '';
      keys.end();
      player.unload().catch(() => undefined);
      api.stop().catch(() => undefined);
    },
    prepare(channel) {
      void ahead(channel.id).then(async (s) => {
        if (!s) return;
        const manifest = proxied(!refused.has(channel.id) && s.fullHd ? s.fullHd.manifest : s.manifest);
        const r = await fetch(manifest);
        if (r.ok) firstPieces(await r.text(), manifest).forEach((piece) => { void psshOf(piece).then((pssh) => { if (pssh) { remember(bare(manifest), pssh); keys.prepare(pssh); } }); });
      }).catch(() => undefined); // it only saves time
    },
    size,
    spot() {
      const base = zero(), range = player.seekRange();
      return base === null || range.end <= range.start ? null : { from: base + range.start * 1000, to: base + range.end * 1000, at: base + video.currentTime * 1000 };
    },
    seek(at) {
      const base = zero(), range = player.seekRange();
      if (base !== null) video.currentTime = Math.max(range.start, Math.min(range.end, (at - base) / 1000));
    },
    pause: () => video.pause(),
    resume: () => { void video.play().catch(() => undefined); },
    until: () => until,
    tracks: listed,
    wished(afresh) {
      if (afresh) delete own[afresh];
      const { audio, subtitles } = listed(), a = own.audio || audioWish() === 'last' ? undefined : best(audio, order());
      const s = own.subtitles !== undefined || subtitleWish() === 'last' ? undefined : best(subtitles, [caption()!]);
      return { audio: a && !a.active ? a : undefined, subtitles: s && !s.active ? s : undefined };
    },
    async chooseAudio(id, byViewer) {
      const track = player.getAudioTracks().find((a) => audioId(a) === id);
      if (byViewer && track) { own.audio = track.language; preferred.audio.set(track.language); }
      if (!track || track.active) return;
      const began = Date.now(), came = arrival('audio');
      player.selectAudioTrack(track);
      if (!await came) return;
      const loaded = Date.now() - began;
      await flush();
      log(`audio ${track.language} loaded after ${loaded} ms, playing after ${Date.now() - began} ms`);
    },
    async chooseSubtitles(id, byViewer) {
      const track = player.getTextTracks().find((x) => String(x.id) === id) || null;
      if (byViewer) { own.subtitles = track ? track.language : null; preferred.subtitles.set(track ? track.language : ''); }
      if (track && track.active) return;
      const came = track && arrival('text');
      if (!track) awaited.text?.();
      player.selectTextTrack(track);
      await came;
    },
  };
}
