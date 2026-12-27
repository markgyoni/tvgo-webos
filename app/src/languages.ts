// Which audio track and subtitles to play by themselves.
/** `last`: what was chosen last, on any channel. */
export type Wish = 'last' | 'hu' | 'en';
/** Broadcasters mark the original sound so, without saying which language it is. `qnh` is RTL's described Hungarian. */
export const isOriginal = (code: string): boolean => code === 'mul' || (/^q[a-t][a-z]$/.test(code) && code !== 'qnh');
const ORIGINAL = 'original';

/** The languages to look for, the best first. */
export function audioOrder(wish: Wish, last: string | null): string[] {
  // RTL's films in English only say that it is the original.
  if (wish === 'en') return ['en', ORIGINAL, 'hu'];
  return wish === 'last' && last && last !== 'hu' ? [last, 'hu'] : ['hu'];
}
/** null: no subtitles. */
export const subtitleLanguage = (wish: Wish, last: string | null): string | null => (wish === 'last' ? last || null : wish);
/** The same as codes, for Shaka. */
export const codesOf = (order: string[]): string[] => order.reduce<string[]>((all, x) => all.concat(x === ORIGINAL ? ['mul', 'qaa'] : x), []);

/** The best of the tracks, or undefined. One with a description only if there is no other in that language. */
export function best<T extends { language: string; description: boolean }>(tracks: T[], order: string[]): T | undefined {
  for (const x of order) {
    const those = tracks.filter((t) => t.language === x || t.language.split('-')[0] === x || (x === ORIGINAL && isOriginal(t.language)));
    if (those.length) return those.find((t) => !t.description) || those[0];
  }
  return undefined;
}
