// Telekom lists most channels twice: "RTL HD" on 8, and the same in lower quality as "RTL" on 992.
import type { Channel, Programme } from '../../shared/api';

const HD = /\s+HD$/i;
const isHd = (c: Pick<Channel, 'name'>): boolean => HD.test(c.name);
// Names that differ by more than the usual.
const SAME: Record<string, string> = { nationalgeographic: 'natgeographic', eurosport: 'eurosport1' };
/** The same for both of a pair: without HD, accents, spaces, and the words that only one of them may have. */
export function keyOf(name: string): string {
  const key = name.replace(HD, '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[\s.&]+/).filter((w) => w && w !== 'tv' && w !== 'channel').join('');
  return SAME[key] || key;
}
export const shortName = (name: string): string => name.replace(HD, '');

/** The HD channels of those that also have one, by id. */
export function twins(list: Channel[]): Map<string, Channel> {
  const hd = new Map<string, Channel>(), found = new Map<string, Channel>();
  list.forEach((c) => { if (isHd(c) && !c.radio) hd.set(keyOf(c.name), c); });
  list.forEach((c) => { const twin = !isHd(c) && !c.radio && hd.get(keyOf(c.name)); if (twin) found.set(c.id, twin); });
  return found;
}
/** One of each, in HD where there is one, and without saying so in the name. */
export function onlyHd(list: Channel[]): Channel[] {
  const pairs = twins(list);
  return list.filter((c) => !pairs.has(c.id)).map((c) => ({ ...c, name: shortName(c.name) }));
}

/** Leaves out what is on at the same time on the HD channel too. */
export function once<T extends { channel: string; programme: Programme }>(found: T[], list: Channel[]): T[] {
  const pairs = twins(list), all = new Set(found.map((f) => `${f.channel}|${f.programme.start}`));
  return found.filter((f) => { const twin = pairs.get(f.channel); return !twin || !all.has(`${twin.id}|${f.programme.start}`); });
}
