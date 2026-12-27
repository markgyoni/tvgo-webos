// What the app and the service say to each other over http://127.0.0.1:47810/api/.

export const PORT = 47810;
export const APP_ID = 'dev.markgyoni.tvgo';

export interface Status { loggedIn: boolean; /** The last login on the TV came to nothing. */ loginFailed: boolean; version: string; node: string }
/** A page on the home network for a phone or computer. */
export interface HomePage { address: string; code: string; qr: string }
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
  /** The same stream up to 1080p. Telekom may refuse it; `until` is when a live one's window ends, in milliseconds since 1970. */
  fullHd?: { manifest: string; until: number | null };
}
/** What to play: a channel, or one of its programmes from the beginning. */
export interface PlayRequest {
  id: string;
  /** Counts the app's starts, so that a licence can be asked for before the answer. */
  turn?: number;
  programme?: { start: number; end: number } }
/** How far a finished programme was watched, here or in Telekom's own app. */
export interface Position {
  id: string; channel: string; start: number; end: number; title: string; image: string;
  /** The programme's own id. */
  programme: string;
  seconds: number; runtime: number;
}
/** An advertising break, in milliseconds since 1970. */
export interface Break { from: number; to: number }
/** The breaks found so far; `done` when there is nothing more to look at. */
export interface Breaks { breaks: Break[]; done: boolean }
/** A programme found by its title. */
export interface Found { channel: string; programme: Programme }
/** A device logged in to the account. */
export interface Device { id: string; name: string; current: boolean }
export interface Failure { error: string; code: string; needLogin: boolean }
