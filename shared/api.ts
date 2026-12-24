// What the app and the service say to each other over http://127.0.0.1:47810/api/.

export const PORT = 47810;
export const APP_ID = 'dev.markgyoni.tvgo';

export interface Status { loggedIn: boolean; version: string; node: string }
export interface LoginPage { address: string; code: string; qr: string }
export interface Channel { id: string; name: string; number: number; logo: string; radio: boolean; adult: boolean; catchup: boolean; favourite: boolean; genres: string[] }
/** One programme in the guide. Times are in milliseconds since 1970. */
export interface Programme {
  id: string; start: number; end: number; title: string;
  series?: string; episode?: string; season?: number; number?: number; genres?: string[]; rating?: string; image?: string;
  /** Can be watched afterwards. */
  catchup: boolean;
  /** Can be watched from its beginning while it is on. */
  restart: boolean;
}
export interface Stream {
  manifest: string;
  type: string;
  /** The same stream up to 1080p. Telekom may refuse it; `until` is when its window ends, in milliseconds since 1970. */
  fullHd?: { manifest: string; until: number };
}
export interface Failure { error: string; code: string; needLogin: boolean }
