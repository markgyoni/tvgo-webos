// The series that are followed. Telekom keeps no such list, so it is on the TV.
import { createSignal } from 'solid-js';
import type { Found, Programme } from '../../shared/api';
import { isList, keep, listIn, seriesNote } from './settings';

export interface Followed { id: string; title: string }

const good = (s: Followed) => typeof s.id === 'string' && typeof s.title === 'string' && !!s.id && !!s.title;
export const parse = (saved: string | null): Followed[] => listIn(saved, good);
const [followed, set] = createSignal(parse(seriesNote.get()));
export { followed };
const save = (list: Followed[]) => { set(list); seriesNote.set(JSON.stringify(list)); };
keep('series', { name: 'followedSeries', valid: (v) => isList(v, good), get: () => JSON.stringify(followed()), set: (v) => save(parse(v)) });

export const follows = (id: string | undefined): boolean => followed().some((s) => s.id === id);
export function unfollow(id: string): void { save(followed().filter((s) => s.id !== id)); }
export function toggleSeries(p: Programme): void {
  if (!p.series) return;
  if (follows(p.series)) unfollow(p.series); else save([...followed(), { id: p.series, title: p.title }].sort((a, b) => a.title.localeCompare(b.title)));
}

/** What was found last, so that coming back shows it at once. */
export const [episodes, setEpisodes] = createSignal<Found[] | null>(null);
