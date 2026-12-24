// The series that are followed. Telekom keeps no such list, so it is on the TV.
import { createSignal } from 'solid-js';
import type { Found, Programme } from '../../shared/api';
import { seriesNote } from './settings';

export interface Followed { id: string; title: string }

export function parse(saved: string | null): Followed[] {
  try { return (JSON.parse(saved || '[]') as Followed[]).filter((s) => s.id && s.title); } catch (e) { return []; }
}
const [followed, set] = createSignal(parse(seriesNote.get()));
export { followed };
const save = (list: Followed[]) => { set(list); seriesNote.set(JSON.stringify(list)); };

export const follows = (id: string | undefined): boolean => followed().some((s) => s.id === id);
export function unfollow(id: string): void { save(followed().filter((s) => s.id !== id)); }
export function toggleSeries(p: Programme): void {
  if (!p.series) return;
  if (follows(p.series)) unfollow(p.series); else save([...followed(), { id: p.series, title: p.title }].sort((a, b) => a.title.localeCompare(b.title)));
}

/** What was found last, so that coming back shows it at once. */
export const [episodes, setEpisodes] = createSignal<Found[] | null>(null);
