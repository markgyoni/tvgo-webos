import { batch, createSignal } from 'solid-js';
import type { Text } from './i18n';
import { FORMAT, type Saved, upgrade } from '../../shared/settingsFile';
import { log } from './api';
import { type Accent, type Hsl, hslOf, PRESETS, RANGE, type Theme } from './colours';

import type { Wish } from './languages';

export type Language = 'hu' | 'en';

let failed = false;
const note = (key: string) => ({
  get: (): string | null => { try { return localStorage.getItem(key); } catch (e) { return null; } },
  set: (value: string): void => {
    try { localStorage.setItem(key, value); } catch (e) {
      // It works until the app closes. Said once: the next ones fail too.
      if (!failed) log(`setting not saved: ${key}: ${(e as Error).message}`);
      failed = true;
    }
  },
});

// Settings of an older version of the app, before anything reads them.
const formatNote = note('format'), before = Number(formatNote.get()) || 1;
if (before < FORMAT) {
  const old: Saved = {};
  try { for (let i = 0; i < localStorage.length; i++) old[localStorage.key(i)!] = localStorage.getItem(localStorage.key(i)!)!; } catch (e) { /* storage is off */ }
  const now = upgrade(old, before);
  Object.keys(now).forEach((key) => { if (now[key] !== old[key]) note(key).set(now[key]!); });
}
if (typeof window !== 'undefined' && before <= FORMAT && formatNote.get() !== String(FORMAT)) formatNote.set(String(FORMAT));

/** What an exported file holds: everything that the viewer has set on this TV and that Telekom does not keep. */
interface Kept { name: Text; valid(value: string): boolean; get(): string | null; set(value: string): void }
const kept: Record<string, Kept> = {};
export function keep(key: string, k: Kept): void { kept[key] = k; }
export function exported(): Saved {
  const out: Saved = {};
  Object.keys(kept).forEach((key) => { const v = kept[key]!.get(); if (v !== null) out[key] = v; });
  return out;
}
/** The settings that a file would change here. null: it holds something that cannot be. Names that are not known are left alone. */
export function changes(from: Saved): string[] | null {
  const known = Object.keys(kept).filter((key) => Object.prototype.hasOwnProperty.call(from, key));
  if (!known.length || known.some((key) => !kept[key]!.valid(from[key]!))) return null;
  return known.filter((key) => from[key] !== kept[key]!.get());
}
/** What to call them on the screen, each once. */
export const namesOf = (keys: string[]): Text[] => keys.map((key) => kept[key]!.name).filter((n, i, all) => all.indexOf(n) === i);
export function take(from: Saved, keys: string[]): void { batch(() => keys.forEach((key) => kept[key]!.set(from[key]!))); }

/** The usable part of a saved list. */
export function listIn<T>(saved: string | null, good: (x: T) => boolean): T[] {
  try {
    const list = JSON.parse(saved || '[]') as T[];
    return Array.isArray(list) ? list.filter((x) => !!x && good(x)) : [];
  } catch (e) { return []; }
}
/** For `valid`: a list with nothing wrong in it. */
export function isList<T>(value: string, good: (x: T) => boolean): boolean {
  try { const list = JSON.parse(value) as T[]; return Array.isArray(list) && list.length === listIn(value, good).length; } catch (e) { return false; }
}

/** A choice that is remembered on the TV; exported if it has a name. */
function remembered<T extends string>(key: string, options: readonly T[], first: T, name?: Text) {
  const saved = note(key), known = (v: string | null) => options.find((o) => o === v);
  const [value, change] = createSignal<T>(known(saved.get()) || first);
  const set = (v: T) => { change(() => v); saved.set(v); };
  if (name) keep(key, { name, valid: (v) => !!known(v), get: value, set: (v) => set(v as T) });
  return [value, set] as const;
}

/** A whole number that is remembered on the TV and exported. */
function measured(key: string, { from, to, first }: { from: number; to: number; first: number }, name: Text) {
  const saved = note(key), good = (v: string | null) => /^\d{1,4}$/.test(v || '') && Number(v) >= from && Number(v) <= to;
  const [value, change] = createSignal(good(saved.get()) ? Number(saved.get()) : first);
  const set = (v: number) => { change(Math.max(from, Math.min(to, v))); saved.set(String(value())); };
  keep(key, { name, valid: good, get: () => String(value()), set: (v) => set(Number(v)) });
  return [value, set] as const;
}

/** The first start follows the TV's own language. */
export const languageOf = (locale: string): Language => (/^hu/i.test(locale) ? 'hu' : 'en');

export const [theme, setTheme] = remembered<Theme>('theme', ['dark', 'black', 'light'], 'dark', 'theme');
export const [accent, setAccent] = remembered<Accent>('accent', ['magenta', 'orange', 'blue', 'custom'], 'magenta', 'accent');
/** The card shown while watching, in pixels of 1920x1080. At the most it still leaves room for the sliders above it. */
export const CARD = { bottom: { from: 0, to: 160, step: 10, first: 60 }, padding: { from: 8, to: 60, step: 4, first: 28 } } as const;
export const [cardBottom, setCardBottom] = measured('cardBottom', CARD.bottom, 'card');
export const [cardPadding, setCardPadding] = measured('cardPadding', CARD.padding, 'card');
/** For how many seconds the channel's name shows after a change. */
export const [bannerTime, setBannerTime] = remembered<'3' | '5' | '10'>('bannerTime', ['3', '5', '10'], '5', 'bannerTime');
export const [language, setLanguage] = remembered<Language>('language', ['hu', 'en'], languageOf(typeof navigator === 'undefined' ? '' : navigator.language), 'language');
/** Whether channels that are there in HD too are shown twice. */
export const [pairs, setPairs] = remembered<'hd' | 'both'>('pairs', ['hd', 'both'], 'hd', 'pairs');
/** The category that the channel buttons go round in when the app starts. */
export const [startIn, setStartIn] = remembered<'all' | 'favourites'>('startIn', ['all', 'favourites'], 'all', 'startIn');
export type SubtitleSize = 'small' | 'normal' | 'large';
export const [subtitleSize, setSubtitleSize] = remembered<SubtitleSize>('subtitleSize', ['small', 'normal', 'large'], 'normal', 'subtitleSize');
/** What to do with advertising in what is watched afterwards. */
export const [ads, setAds] = remembered<'button' | 'auto' | 'off'>('ads', ['button', 'auto', 'off'], 'button', 'ads');
/** The parental lock: programmes from this age on ask for the PIN. */
export type LockAge = 'off' | '6' | '12' | '16' | '18';
export const [lockAge, setLockAge] = remembered<LockAge>('lockAge', ['off', '6', '12', '16', '18'], 'off', 'lock');
export const [lockUnrated, setLockUnrated] = remembered<'lock' | 'allow'>('lockUnrated', ['lock', 'allow'], 'lock', 'lock');
/** Whether the account has a PIN, as Telekom said last. */
export const [hasPin, setHasPin] = remembered<'yes' | 'no' | 'unknown'>('hasPin', ['yes', 'no', 'unknown'], 'unknown');

const customNote = note('custom');
/** The viewer's own colour, as it was saved; begins as the first preset. */
export function savedColour(saved: string | null): Hsl {
  return colourIn(saved) || hslOf(PRESETS.magenta);
}
function colourIn(saved: string | null): Hsl | null {
  const [h, s, l] = (saved || '').split(',').map(Number), within = (v: number | undefined, [from, to]: readonly [number, number]) => v !== undefined && v >= from && v <= to;
  return within(h, [0, 359]) && within(s, RANGE.s) && within(l, RANGE.l) ? { h: h!, s: s!, l: l! } : null;
}
const [custom, changeCustom] = createSignal<Hsl>(savedColour(customNote.get()));
export { custom };
export function setCustom(c: Hsl): void { changeCustom(c); customNote.set([c.h, c.s, c.l].join()); }
keep('custom', { name: 'accent', valid: (v) => !!colourIn(v), get: customNote.get, set: (v) => setCustom(colourIn(v)!) });
// The demo's key, so the last channel carries over.
export const lastChannel = note('last');
/** The channel list as it was last, and what the last channel's licence needed, for a fast start. */
export const channelsNote = note('channels');
export const keysNote = note('keys');
export const remindersNote = note('reminders');
export const seriesNote = note('series');
/** Ids of the channels that the viewer has hidden. */
export const hiddenNote = note('hidden');
/** The languages to switch to by themselves. */
export const [audioWish, setAudioWish] = remembered<Wish>('audioWish', ['last', 'hu', 'en'], 'last', 'audioWish');
export const [subtitleWish, setSubtitleWish] = remembered<Wish>('subtitleWish', ['last', 'hu', 'en'], 'last', 'subtitleWish');
/** Languages chosen last; empty subtitles mean off. */
export const preferred = { audio: note('audio'), subtitles: note('subtitles') };
const isLanguage = (v: string) => /^[a-zA-Z0-9-]{0,20}$/.test(v);
keep('audio', { name: 'audio', valid: isLanguage, ...preferred.audio });
keep('subtitles', { name: 'subtitles', valid: isLanguage, ...preferred.subtitles });
