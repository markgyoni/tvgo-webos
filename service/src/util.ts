import * as crypto from 'crypto';

/** What went wrong, as a word the app can translate. The message is for the log. */
export type ErrorCode =
  | 'overtaken' | 'notLoggedIn' | 'loginExpired' | 'badAddress' | 'network' | 'telekom' | 'vpn'
  | 'notSubscribed' | 'unknownChannel' | 'notInArchive' | 'noStream' | 'licence' | 'internal';

export class EngineError extends Error {
  code: ErrorCode;
  /** Telekom's own error number, when it gave one. */
  number?: number;
  /** HTTP status of Telekom's answer. */
  status?: number;
  constructor(code: ErrorCode, message: string, extra?: { number?: number; status?: number }) {
    super(message);
    this.code = code;
    Object.assign(this, extra);
  }
  get needLogin(): boolean { return this.code === 'notLoggedIn' || this.code === 'loginExpired'; }
}

export function uuid(): string {
  const b = crypto.randomBytes(16);
  b[6] = (b[6]! & 15) | 64;
  b[8] = (b[8]! & 63) | 128;
  return b.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/** A time as Telekom writes it. */
export const iso = (time: number): string => new Date(time).toISOString().replace(/\.\d+/, '');
export const sha256 = (s: string): string => crypto.createHash('sha256').update(s).digest('hex');
export const HOUR = 3600 * 1000;
export const DAY = 24 * HOUR;
