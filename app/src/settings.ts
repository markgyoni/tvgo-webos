import { createSignal } from 'solid-js';

export type Theme = 'dark' | 'light';
export type Quality = 'fullHd' | 'hd';
export type Language = 'hu' | 'en';

/** A choice that is remembered on the TV. */
function remembered<T extends string>(key: string, options: readonly T[], first: T) {
  let saved: string | null = null;
  try { saved = localStorage.getItem(key); } catch (e) { /* storage is off: nothing is remembered */ }
  const [value, set] = createSignal<T>(options.find((o) => o === saved) || first);
  return [value, (v: T) => {
    set(() => v);
    try { localStorage.setItem(key, v); } catch (e) { /* as above */ }
  }] as const;
}

/** The first start follows the TV's own language. */
export const languageOf = (locale: string): Language => (/^hu/i.test(locale) ? 'hu' : 'en');

export const [theme, setTheme] = remembered<Theme>('theme', ['dark', 'light'], 'dark');
export const [quality, setQuality] = remembered<Quality>('quality', ['fullHd', 'hd'], 'fullHd');
export const [language, setLanguage] = remembered<Language>('language', ['hu', 'en'], languageOf(typeof navigator === 'undefined' ? '' : navigator.language));

const note = (key: string) => ({
  get: (): string | null => { try { return localStorage.getItem(key); } catch (e) { return null; } },
  set: (value: string): void => { try { localStorage.setItem(key, value); } catch (e) { /* not remembered */ } },
});
// The demo's key, so the last channel carries over.
export const lastChannel = note('last');
/** Languages chosen last; empty subtitles mean off. */
export const preferred = { audio: note('audio'), subtitles: note('subtitles') };
