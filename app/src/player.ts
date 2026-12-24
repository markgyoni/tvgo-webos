import shaka from 'shaka-player/dist/shaka-player.dash.js';
import type { Channel, Programme } from '../../shared/api';
import { api, ApiError, log, SERVICE } from './api';
import type { Text } from './i18n';
import type { Kind, Problem } from './recover';
import { preferred, quality } from './settings';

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
  chooseAudio(id: string): void;
  /** null turns subtitles off. */
  chooseSubtitles(id: string | null): void;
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
  if (uri.indexOf(SERVICE) === 0) return uri;
  const u = new URL(uri);
  return `${SERVICE}/p/${u.protocol.slice(0, -1)}/${u.host}${u.pathname}${u.search}`;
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

export async function createPlayer(video: HTMLVideoElement, events: PlayerEvents): Promise<Player> {
  shaka.polyfill.installAll();
  const player = new shaka.Player();
  await player.attach(video);
  player.configure({
    drm: { servers: { [WIDEVINE]: SERVICE + '/api/license' }, parseInbandPsshEnabled: true, retryParameters: { maxAttempts: 1 } },
    streaming: { bufferingGoal: 20, rebufferingGoal: 2 },
  });
  const { MANIFEST, SEGMENT } = shaka.net.NetworkingEngine.RequestType;
  player.getNetworkingEngine()!.registerRequestFilter((type: number, request: { uris: string[] }) => {
    if (type === MANIFEST || type === SEGMENT) request.uris = request.uris.map(proxied);
  });
  player.addEventListener('error', (e: unknown) => {
    const { detail } = e as { detail: { severity?: number; code?: number } };
    if (detail.code === INTERRUPTED) return;
    if (detail.severity === RECOVERABLE) return report(detail, 'player goes on after');
    report(detail);
    events.failed(explain(detail));
  });
  ['trackschanged', 'audiotrackschanged', 'textchanged', 'variantchanged', 'adaptation'].forEach((name) => player.addEventListener(name, events.tracksChanged));

  navigator.requestMediaKeySystemAccess(WIDEVINE, [{ initDataTypes: ['cenc'], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.64001f"' }] }])
    .then(() => log('Widevine present: ' + navigator.userAgent), (e: Error) => log('NO WIDEVINE: ' + e.message));

  video.addEventListener('ended', () => events.ended());

  let playing: Replay | null = null;
  /** The time of the broadcast at the stream's zero. */
  const zero = (): number | null => {
    if (player.isLive()) return player.getPresentationStartTimeAsDate()?.getTime() ?? null;
    return playing ? playing.programme.start - player.seekRange().start * 1000 : null;
  };

  let starts = 0, until: number | null = null;
  const refused = new Set<string>(); // channels without Full HD, until the app is opened again
  const size = () => { const v = player.getVariantTracks().find((x) => x.active); return v && v.width ? `${v.width}×${v.height}` : ''; };
  // A finished programme is a recording, counted from its beginning; one that is still on is live, and counted by the clock.
  const load = (manifest: string) => player.load(manifest,
    !playing ? null : playing.programme.end <= Date.now() ? (playing.at - playing.programme.start) / 1000 : new Date(playing.at), 'application/dash+xml');
  return {
    async start(channel, replay) {
      const mine = ++starts, began = Date.now(), overtaken = () => mine !== starts;
      try {
        await player.unload();
        if (overtaken()) return null;
        const stream = await api.play({ id: channel.id, programme: replay ? { start: replay.programme.start, end: replay.programme.end } : undefined });
        if (overtaken()) return null;
        const audio = preferred.audio.get();
        player.configure({ preferredAudio: (audio && audio !== 'hu' ? [audio, 'hu'] : ['hu']).map((language) => ({ language })) });
        until = null;
        playing = replay;
        let full = quality() === 'fullHd' && !refused.has(channel.id) ? stream.fullHd : undefined;
        if (full) {
          try {
            await load(full.manifest);
            until = full.until;
          } catch (e) {
            if (overtaken()) return null;
            report(e, 'no Full HD:');
            // With the network down, the usual stream fails too, and says nothing about this one.
            if (explain(e).kind !== 'network' || (e as { code?: number }).code === 1001) refused.add(channel.id);
            full = undefined;
          }
        }
        if (!full) await load(stream.manifest);
        if (overtaken()) return null;
        const subtitles = preferred.subtitles.get();
        player.selectTextTrack((subtitles && player.getTextTracks().find((x) => x.language === subtitles)) || null);
        await video.play();
        const track = player.getVariantTracks().find((x) => x.active);
        log(`PLAYING ${channel.name}${replay ? ' from the archive' : ''} ${size()} of ${Math.max(0, ...player.getVariantTracks().map((x) => x.height || 0))}p ${track?.videoCodec}/${track?.audioCodec} after ${Date.now() - began} ms`);
        return overtaken() ? null : size();
      } catch (e) {
        if (overtaken() || (e as { code?: unknown }).code === INTERRUPTED) return null;
        report(e);
        throw e;
      }
    },
    stop() {
      starts++;
      player.unload().catch(() => undefined);
      api.stop().catch(() => undefined);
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
    tracks() {
      const audio = new Map<string, Track>();
      player.getAudioTracks().forEach((a) => {
        const id = audioId(a), known = audio.get(id);
        if (!known || a.active) audio.set(id, { id, language: a.language, description: described(a), channels: a.channelsCount || 2, active: a.active });
      });
      return {
        audio: Array.from(audio.values()),
        subtitles: player.getTextTracks().map((x) => ({ id: String(x.id), language: x.language, description: false, channels: 0, active: x.active })),
      };
    },
    chooseAudio(id) {
      const track = player.getAudioTracks().find((a) => audioId(a) === id);
      if (!track) return;
      preferred.audio.set(track.language);
      player.selectAudioTrack(track);
    },
    chooseSubtitles(id) {
      const track = player.getTextTracks().find((x) => String(x.id) === id) || null;
      preferred.subtitles.set(track ? track.language : '');
      player.selectTextTrack(track);
    },
  };
}
