// Telekom's manifests, made simple for Shaka: it plays what `keys.ts` unlocks, and needs to know nothing about protection.
// Shaka would otherwise read the first piece of every quality for the key's id, sixteen requests in all.

/** Where a box's content begins, or -1. */
export function box(data: Uint8Array, name: string, from = 0): number {
  const [a, b, c, d] = Array.from(name, (x) => x.charCodeAt(0));
  for (let i = Math.max(4, from); i < data.length - 4; i++) if (data[i] === a && data[i + 1] === b && data[i + 2] === c && data[i + 3] === d) return i + 4;
  return -1;
}

const SETS = /<AdaptationSet[\s\S]*?<\/AdaptationSet>/g;
const attribute = (tag: string, name: string) => (tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1];

/** Takes out the marks of protection, and the tracks for fast winding, which nothing here uses. Subtitles get the name that Shaka knows; it leaves out what is called "subtitle". */
export function simple(xml: string): string {
  return xml.replace(SETS, (set) => (set.indexOf('dashif.org/guidelines/trickmode') >= 0 ? '' : set))
    .replace(/<ContentProtection\b[^>]*\/>|<ContentProtection\b[\s\S]*?<\/ContentProtection>/g, '').replace(/(<AdaptationSet\b[^>]*\scontentType=)"subtitle"/g, '$1"text"');
}

/** The addresses of each protected track's first piece, which says what key it needs. */
export function firstPieces(xml: string, address: string): string[] {
  const found: string[] = [];
  (xml.match(SETS) || []).forEach((set) => {
    const template = set.match(/<SegmentTemplate[^>]*>/), quality = set.match(/<Representation[^>]*>/), first = template && attribute(template[0], 'initialization');
    if (!quality || !first || set.indexOf('dashif.org/guidelines/trickmode') >= 0 || set.indexOf('<ContentProtection') < 0) return;
    const piece = first.replace(/&amp;/g, '&').replace('$Bandwidth$', attribute(quality[0], 'bandwidth') || '').replace('$RepresentationID$', attribute(quality[0], 'id') || '');
    found.push(new URL(piece, address).href);
  });
  return found;
}
