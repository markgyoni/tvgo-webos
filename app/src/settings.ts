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
/** Whether channels that are there in HD too are shown twice. */
export const [pairs, setPairs] = remembered<'hd' | 'both'>('pairs', ['hd', 'both'], 'hd');
export type SubtitleSize = 'small' | 'normal' | 'large';
export const [subtitleSize, setSubtitleSize] = remembered<SubtitleSize>('subtitleSize', ['small', 'normal', 'large'], 'normal');
/** What to do with advertising in what is watched afterwards. */
export const [ads, setAds] = remembered<'button' | 'auto' | 'off'>('ads', ['button', 'auto', 'off'], 'button');
/** The parental lock: programmes from this age on ask for the PIN. */
export type LockAge = 'off' | '6' | '12' | '16' | '18';
export const [lockAge, setLockAge] = remembered<LockAge>('lockAge', ['off', '6', '12', '16', '18'], 'off');
export const [lockUnrated, setLockUnrated] = remembered<'lock' | 'allow'>('lockUnrated', ['lock', 'allow'], 'lock');
/** Whether the account has a PIN, as Telekom said last. */
export const [hasPin, setHasPin] = remembered<'yes' | 'no' | 'unknown'>('hasPin', ['yes', 'no', 'unknown'], 'unknown');

const note = (key: string) => ({
  get: (): string | null => { try { return localStorage.getItem(key); } catch (e) { return null; } },
  set: (value: string): void => { try { localStorage.setItem(key, value); } catch (e) { /* not remembered */ } },
});
// The demo's key, so the last channel carries over.
export const lastChannel = note('last');
/** The channel list as it was last, and what the last channel's licence needed, for a fast start. */
export const channelsNote = note('channels');
export const keysNote = note('keys');
export const remindersNote = note('reminders');
export const seriesNote = note('series');
/** Ids of the channels that the viewer has hidden. */
export const hiddenNote = note('hidden');
/** Languages chosen last; empty subtitles mean off. */
export const preferred = { audio: note('audio'), subtitles: note('subtitles') };
