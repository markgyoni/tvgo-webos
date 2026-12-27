// Which channels a category has, and which one comes next in it.
import type { Channel } from '../../shared/api';

export const ALL = '*all', FAVOURITES = '*favourites', RADIO = '*radio', HIDDEN = '*hidden';

export interface Lineup {
  /** By Telekom's numbers. */
  channels: Channel[];
  /** In the viewer's own order, which gives them their own numbers: 1, 2, 3… */
  favourites: Channel[];
  hidden: Channel[];
}
export const byNumber = (list: Channel[]): Channel[] => list.slice().sort((a, b) => a.number - b.number);

export function members(of: string, { channels, favourites, hidden }: Lineup): Channel[] {
  if (of === FAVOURITES) return favourites;
  if (of === HIDDEN) return hidden;
  if (of === RADIO) return channels.filter((c) => c.radio);
  return of === ALL ? channels : channels.filter((c) => !c.radio && c.genres.indexOf(of) >= 0);
}
/** The channel that many places on, round and round. One that is not in the list counts from where its number would be, or from outside a list of favourites. */
export function beside(list: Channel[], at: number, by: number, number: number, own: boolean): Channel | undefined {
  if (at < 0) {
    at = own ? 0 : Math.max(0, list.findIndex((c) => c.number > number));
    if (by > 0) by--;
  }
  return list[(((at + by) % list.length) + list.length) % list.length];
}
/** Puts a channel before another one, or at the end. */
export function moved(list: Channel[], id: string, before: string | null): Channel[] {
  const rest = list.filter((c) => c.id !== id), at = before === null ? rest.length : rest.findIndex((c) => c.id === before);
  rest.splice(at, 0, list.find((c) => c.id === id)!);
  return rest;
}
