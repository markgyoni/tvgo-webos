// What is on now and next, on every channel.
import { createSignal } from 'solid-js';
import type { Programme } from '../../shared/api';
import { api, log } from './api';

const MINUTE = 60000;
const AHEAD = 180 * MINUTE, BEHIND = 60 * MINUTE, REFRESH = 10 * MINUTE;

const [programmes, setProgrammes] = createSignal<Record<string, Programme[]>>({});
/** Now, to a third of a minute: what depends on it is drawn again only then. */
export const [clock, setClock] = createSignal(Date.now());
let at = 0, loading: Promise<void> | null = null;

export function loadOnAir(): Promise<void> {
  const now = Date.now();
  if (loading) return loading;
  if (document.hidden || now - at < REFRESH) return Promise.resolve();
  // Without a guide the channels still play.
  loading = api.guide(now - BEHIND, now + AHEAD)
    .then((d) => { setProgrammes(d); at = now; }, (e: Error) => log('on air: ' + e.message))
    .then(() => { loading = null; });
  return loading;
}
export function startClock(): void {
  setInterval(() => { setClock(Date.now()); if (at) void loadOnAir(); }, MINUTE / 3);
}

export const airing = (id: string, at = clock()): Programme | undefined => programmes()[id]?.find((p) => p.start <= at && p.end > at);
export const following = (id: string, at = clock()): Programme | undefined => programmes()[id]?.find((p) => p.start > at);
/** How much of it is over, from 0 to 1. */
export const progress = (p: Programme): number => Math.min(1, Math.max(0, (clock() - p.start) / (p.end - p.start)));

const two = (n: number) => (n < 10 ? '0' : '') + n;
export function hour(time: number): string { const d = new Date(time); return `${two(d.getHours())}:${two(d.getMinutes())}`; }
/** Season and episode, and the episode's title: "S1 E4 · Title". */
export function episode(p: Programme): string {
  const number = p.number ? (p.season ? `S${p.season} E${p.number}` : `E${p.number}`) : '';
  return [number, p.episode].filter(Boolean).join(' · ');
}
