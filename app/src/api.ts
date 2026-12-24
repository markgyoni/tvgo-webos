import { APP_ID, Channel, Device, Failure, Found, LoginPage, PlayRequest, PORT, Position, Programme, Status, Stream } from '../../shared/api';

export const SERVICE = `http://127.0.0.1:${PORT}`;

export class ApiError extends Error {
  constructor(message: string, readonly code: string, readonly needLogin: boolean) { super(message); }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(SERVICE + '/api/' + path, body === undefined ? {} : { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
  } catch (e) { throw new ApiError('no answer from the service', 'service', false); }
  const d = await r.json() as T & Failure;
  if (!r.ok) throw new ApiError(d.error || 'HTTP ' + r.status, d.code || 'internal', !!d.needLogin);
  return d;
}

export const api = {
  status: () => call<Status>('status'),
  loginPage: () => call<LoginPage>('login-page'),
  channels: () => call<Channel[]>('channels'),
  guide: (from: number, to: number) => call<Record<string, Programme[]>>(`guide?from=${from}&to=${to}`),
  plot: (channel: string, start: number) => call<{ plot: string }>(`plot?channel=${encodeURIComponent(channel)}&start=${start}`),
  favourite: (id: string, on: boolean) => call<object>('favourite', { id, on }),
  move: (id: string, before: string | null) => call<object>('move', { id, before }),
  play: (request: PlayRequest) => call<Stream>('play', request),
  positions: () => call<Position[]>('positions'),
  savePosition: (p: { channel: string; programme: string; start: number; end: number; seconds: number; runtime: number }) => call<object>('position', p),
  forgetPosition: (id: string) => call<object>('forget', { id }),
  search: (text: string) => call<Found[]>('search?text=' + encodeURIComponent(text)),
  devices: () => call<Device[]>('devices'),
  removeDevice: (id: string) => call<object>('remove-device', { id }),
  parental: () => call<{ pin: boolean }>('parental'),
  checkPin: (pin: string) => call<{ right: boolean }>('pin', { pin }),
  troubles: () => call<string[]>('troubles'),
  logout: () => call<object>('logout', {}),
  stop: () => call<object>('stop', {}),
};

export function log(message: string): void {
  console.log(message);
  call('log', message).catch(() => undefined);
}

interface Bridge { onservicecallback: (answer: string) => void; call(uri: string, payload: string): void }
declare global {
  interface Window {
    PalmServiceBridge?: new () => Bridge;
    webOSSystem?: { platformBack?(): void; deviceInfo?: string };
    PalmSystem?: { platformBack?(): void; deviceInfo?: string };
  }
}

let bridge: Bridge | null = null; // kept: the service runs while this subscription lives

/** Starts the service on a TV. On a computer or in LG's Simulator it is started by hand, so only check that it answers. */
export async function startService(): Promise<Status> {
  const { PalmServiceBridge } = window;
  if (PalmServiceBridge) {
    await new Promise<void>((done) => {
      bridge = new PalmServiceBridge();
      bridge.onservicecallback = (answer) => {
        const d = JSON.parse(answer) as { returnValue?: boolean; errorText?: string };
        if (!d.returnValue) console.log('service: ' + (d.errorText || answer));
        done();
      };
      bridge.call(`luna://${APP_ID}.service/start`, '{"subscribe":true}');
      setTimeout(done, 15000);
    });
  }
  return api.status();
}

/** LG's own handling of Back on the first screen: webOS 6 asks whether to exit; its checklist wants Home on webOS 23 to 25. */
export function leave(): void {
  const system = window.webOSSystem || window.PalmSystem;
  if (system && system.platformBack) system.platformBack(); else window.close();
}
