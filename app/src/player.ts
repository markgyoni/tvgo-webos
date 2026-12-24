import shaka from 'shaka-player/dist/shaka-player.dash.js';
import type { Channel } from '../../shared/api';
import { api, ApiError, log, SERVICE } from './api';
import type { Text } from './i18n';

const INTERRUPTED = 7000; // Shaka: the next channel was asked for
const WIDEVINE = 'com.widevine.alpha';

export interface Problem { text: Text; code?: string; needLogin: boolean }
export interface Player {
  /** Resolves to the picture size, or null when another start overtook this one. */
  start(channel: Channel): Promise<string | null>;
  stop(): void;
}

const API_TEXTS: Record<string, Text> = {
  notLoggedIn: 'errorNotLoggedIn', loginExpired: 'errorLoginExpired', network: 'errorNetwork', telekom: 'errorTelekom', vpn: 'errorVpn',
  notSubscribed: 'errorNotSubscribed', unknownChannel: 'errorUnknownChannel', licence: 'errorLicence',
};

/** Turns any failure into a text the viewer can understand. */
export function explain(e: unknown): Problem {
  if (e instanceof ApiError) return { text: API_TEXTS[e.code] || 'errorTelekom', needLogin: e.needLogin };
  const code = Number((e as { code?: unknown } | null)?.code);
  if (!code) return { text: 'errorPlayback', needLogin: false };
  const text: Text = code === 6007 ? 'errorLicence' : code >= 6000 && code < 7000 ? 'errorDrm' : code >= 1000 && code < 2000 ? 'errorNetwork' : 'errorPlayback';
  return { text, code: String(code), needLogin: false };
}

/** Media goes through the service, which adds the headers and certificates that Telekom's servers need. */
export function proxied(uri: string): string {
  if (uri.indexOf(SERVICE) === 0) return uri;
  const u = new URL(uri);
  return `${SERVICE}/p/${u.protocol.slice(0, -1)}/${u.host}${u.pathname}${u.search}`;
}

function report(e: unknown): void {
  const { code, message, data } = (e || {}) as { code?: unknown; message?: string; data?: unknown };
  let more = '';
  try { more = JSON.stringify(data)?.slice(0, 500) || ''; } catch (x) { /* not printable */ }
  log(`PLAYER ERROR ${code || ''} ${message} ${more}`);
}

export async function createPlayer(video: HTMLVideoElement, onError: (p: Problem) => void): Promise<Player> {
  shaka.polyfill.installAll();
  const player = new shaka.Player();
  await player.attach(video);
  player.configure({
    drm: { servers: { [WIDEVINE]: SERVICE + '/api/license' }, parseInbandPsshEnabled: true, retryParameters: { maxAttempts: 1 } },
    preferredAudio: [{ language: 'hu' }],
    streaming: { bufferingGoal: 20, rebufferingGoal: 2 },
  });
  const { MANIFEST, SEGMENT } = shaka.net.NetworkingEngine.RequestType;
  player.getNetworkingEngine()!.registerRequestFilter((type: number, request: { uris: string[] }) => {
    if (type === MANIFEST || type === SEGMENT) request.uris = request.uris.map(proxied);
  });
  player.addEventListener('error', (e: unknown) => { const { detail } = e as { detail: unknown }; report(detail); onError(explain(detail)); });

  navigator.requestMediaKeySystemAccess(WIDEVINE, [{ initDataTypes: ['cenc'], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.64001f"' }] }])
    .then(() => log('Widevine present: ' + navigator.userAgent), (e: Error) => log('NO WIDEVINE: ' + e.message));

  let starts = 0;
  return {
    async start(channel) {
      const mine = ++starts, began = Date.now(), overtaken = () => mine !== starts;
      try {
        await player.unload();
        if (overtaken()) return null;
        const stream = await api.play(channel.id);
        if (overtaken()) return null;
        await player.load(stream.manifest, null, 'application/dash+xml');
        if (overtaken()) return null;
        await video.play();
        const track = player.getVariantTracks().find((x: { active: boolean }) => x.active);
        const size = track && track.width ? `${track.width}×${track.height}` : '';
        log(`PLAYING ${channel.name} ${size} ${track?.videoCodec}/${track?.audioCodec} after ${Date.now() - began} ms`);
        return overtaken() ? null : size;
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
  };
}
