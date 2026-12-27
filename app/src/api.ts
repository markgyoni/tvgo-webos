import { Breaks, Channel, Device, Failure, Found, HomePage, PlayRequest, PORT, Position, Programme, Status, Stream } from '../../shared/api';

let key = '';
/** The service's address. On the TV it has a key in it that only the app is told, so that no page in the TV's browser can use the service. */
export const service = (): string => `http://127.0.0.1:${PORT}${key && '/' + key}`;

export class ApiError extends Error {
  constructor(message: string, readonly code: string, readonly needLogin: boolean) { super(message); }
}

/** Everything that is asked for waits for this. */
const started: Promise<void> = Promise.resolve(typeof window === 'undefined' ? undefined : window.serviceStart).then((answer) => {
  const d = answer ? JSON.parse(answer) as { returnValue?: boolean; errorText?: string; key?: string } : null;
  if (d && !d.returnValue) console.log('service: ' + (d.errorText || answer));
  if (d && d.key) key = d.key;
});

async function call<T>(path: string, body?: unknown): Promise<T> {
  await started;
  let r: Response;
  try {
    r = await fetch(service() + '/api/' + path, body === undefined ? {} : { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
  } catch (e) { throw new ApiError('no answer from the service', 'service', false); }
  const d = await r.json() as T & Failure;
  if (!r.ok) throw new ApiError(d.error || 'HTTP ' + r.status, d.code || 'internal', !!d.needLogin);
  return d;
}

/** Raw bytes both ways. */
async function licence(challenge: ArrayBuffer, turn: number): Promise<ArrayBuffer> {
  let r: Response;
  try { r = await fetch(`${service()}/api/license?turn=${turn}`, { method: 'POST', body: challenge }); } catch (e) { throw new ApiError('no answer from the service', 'service', false); }
  if (r.ok) return r.arrayBuffer();
  const d = await r.json() as Failure;
  throw new ApiError(d.error, d.code, d.needLogin);
}

export const api = {
  licence,
  status: () => call<Status>('status'),
  /** The address of Telekom's own login page. Its login is waited for from now on. */
  beginLogin: () => call<{ address: string }>('begin-login', {}),
  loginPage: () => call<HomePage>('login-page'),
  /** Offers these settings on the page for the phone; the same page each time until it is closed. */
  openTransfer: (file: string) => call<HomePage>('transfer', { file }),
  /** The file that was sent from the phone, once. */
  sent: () => call<{ file: string | null }>('transfer'),
  closeTransfer: () => call<object>('close-transfer', {}),
  channels: () => call<Channel[]>('channels'),
  guide: (from: number, to: number) => call<Record<string, Programme[]>>(`guide?from=${from}&to=${to}`),
  plot: (channel: string, start: number) => call<{ plot: string }>(`plot?channel=${encodeURIComponent(channel)}&start=${start}`),
  favourite: (id: string, on: boolean) => call<object>('favourite', { id, on }),
  move: (id: string, before: string | null) => call<object>('move', { id, before }),
  play: (request: PlayRequest) => call<Stream>('play', request),
  ahead: (id: string) => call<Stream | null>('ahead?id=' + encodeURIComponent(id)),
  positions: () => call<Position[]>('positions'),
  savePosition: (p: { channel: string; programme: string; start: number; end: number; seconds: number; runtime: number }) => call<object>('position', p),
  forgetPosition: (id: string) => call<object>('forget', { id }),
  search: (text: string) => call<Found[]>('search?text=' + encodeURIComponent(text)),
  episodes: (series: string[]) => call<Found[]>('episodes?series=' + series.map(encodeURIComponent).join()),
  breaks: (channel: string, start: number, end: number, from: number) => call<Breaks>(`breaks?channel=${encodeURIComponent(channel)}&start=${start}&end=${end}&from=${Math.round(from)}`),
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

declare global {
  interface Window {
    serviceStart?: Promise<string>;
    webOSSystem?: { platformBack?(): void; deviceInfo?: string };
    PalmSystem?: { platformBack?(): void; deviceInfo?: string };
  }
}

/** The service, which `index.html` starts on a TV. On a computer or in LG's Simulator it is started by hand, so only check that it answers. */
export function startService(): Promise<Status> { return api.status(); }

/** LG's own handling of Back on the first screen: webOS 6 asks whether to exit; its checklist wants Home on webOS 23 to 25. */
export function leave(): void {
  const system = window.webOSSystem || window.PalmSystem;
  if (system && system.platformBack) system.platformBack(); else window.close();
}
