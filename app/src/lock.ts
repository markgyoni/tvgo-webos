// The parental lock. Telekom keeps the PIN; keeping to the age limit is up to each app, as in Telekom's own.
import type { Channel, Programme } from '../../shared/api';
import { api, log } from './api';
import { hasPin, lockAge, lockUnrated, setHasPin } from './settings';

const UNLOCKED_FOR = 6 * 3600000;

/** The age in a rating: "12+" is 12, "0-99" is 0. null when there is none. */
export function ratingAge(rating?: string): number | null {
  const m = /^(\d+)(\+|-99)?$/.exec((rating || '').trim());
  return m ? Number(m[1]) : null;
}

export interface Rules { pin: 'yes' | 'no' | 'unknown'; age: string; unrated: 'lock' | 'allow' }
/** Whether these rules ask for the PIN. */
export function holds(rules: Rules, channel: Pick<Channel, 'adult' | 'radio'>, programme?: Pick<Programme, 'rating'>): boolean {
  if (rules.pin === 'no') return false; // without a PIN on the account nobody could open it
  if (channel.adult) return true;
  if (rules.age === 'off' || channel.radio) return false;
  const age = ratingAge(programme?.rating);
  return age === null ? rules.unrated === 'lock' : age >= Number(rules.age);
}

const opened = new Map<string, number>();
const keyOf = (channel: Channel, start: number) => `${channel.id}|${start}`;
/** Remembers that the PIN was given for a programme. */
export function open(channel: Channel, start: number): void { opened.set(keyOf(channel, start), Date.now()); }

/** Whether a programme needs the PIN now. */
export function isLocked(channel: Channel, programme?: Programme): boolean {
  return holds({ pin: hasPin(), age: lockAge(), unrated: lockUnrated() }, channel, programme)
    && Date.now() - (opened.get(keyOf(channel, programme?.start || 0)) || 0) > UNLOCKED_FOR;
}
/** False: nothing on this channel can be locked, so there is no need to look its programme up. */
export const canLock = (channel: Channel): boolean => hasPin() !== 'no' && (channel.adult || (lockAge() !== 'off' && !channel.radio));

export function loadPin(): void { api.parental().then((d) => setHasPin(d.pin ? 'yes' : 'no'), (e: Error) => log('parental lock: ' + e.message)); }
