// What is on screen, and what the remote does while watching.
import { batch, createEffect, createMemo, createRoot, createSignal, on } from 'solid-js';
import { createStore, reconcile } from 'solid-js/store';
import type { Channel, Position, Programme, Status } from '../../shared/api';
import { api, leave, log, startService } from './api';
import type { Text } from './i18n';
import type { Key } from './nav';
import { loadPin } from './lock';
import { loadOnAir, startClock } from './onair';
import { explain } from './player';
import { channelsNote, lastChannel } from './settings';
import { behind, current, hold, locked, paused, picture, play, prepare, previous, problem, quit, setProblem, sleepIn, sleepSoon, startWatching, unlock, wind } from './watch';

export type Menu = 'channels' | 'guide' | 'continue' | 'search' | 'settings';
export type Picker = 'audio' | 'subtitles' | 'sleep';

/** A signal that goes back to empty after a while. */
function fading<T>(ms: number) {
  const [value, set] = createSignal<T | null>(null);
  let timer = 0;
  return [value, (v: T | null) => {
    clearTimeout(timer);
    set(() => v);
    if (v !== null) timer = window.setTimeout(() => set(null), ms);
  }] as const;
}

export const [status, setStatus] = createSignal<Status | null>(null);
// A store, so that a changed channel or order redraws only what changed.
const [store, setStore] = createStore<{ channels: Channel[] }>({ channels: [] });
export const channels = (): Channel[] => store.channels;
function setChannels(list: Channel[]): void {
  channelsNote.set(JSON.stringify(list));
  setStore('channels', reconcile(list, { key: 'id' }));
}
function knownChannels(): Channel[] {
  try { return JSON.parse(channelsNote.get() || '[]') as Channel[]; } catch (e) { return []; }
}
/** The category chosen in the channel list; empty for all. */
export const [category, setCategory] = createSignal('');
/** A short message, shown for a moment. */
export const [message, setMessage] = fading<Text>(5000);
export const [loggingIn, setLoggingIn] = createSignal(false);
export const [menu, setMenu] = createSignal<Menu | null>(null);
/** The channel's name and number, shown for a moment. */
export const [banner, setBanner] = fading<true>(5000);
/** The same with buttons; stays while they are used. */
export const [controls, setControls] = fading<true>(10000);
export const [picker, setPicker] = createSignal<Picker | null>(null);
const [typedDigits, setTyped] = createSignal('');
export const typed = typedDigits;
/** The page with the TV's abilities is open. */
export const [checking, setChecking] = createSignal(false);
/** A question to answer with yes or no. */
export const [question, setQuestion] = createSignal<{ text: Text; about?: string; name: Text; yes: () => void } | null>(null);

/** Shows the pad for the PIN. */
export interface PinAsked { reason: Text; right: () => void; back: () => void }
const [forSettings, setForSettings] = createSignal<PinAsked | null>(null);
/** The programme whose lock the viewer has left closed. */
const [leftClosed, setLeftClosed] = createSignal<object | null>(null);
export const pinAsked = createRoot(() => createMemo((): PinAsked | null => {
  const l = locked();
  if (forSettings()) return forSettings();
  if (!l || menu() || loggingIn() || leftClosed() === l) return null;
  return { reason: 'pinNeeded', right: unlock, back: () => setLeftClosed(l) };
}));
export function askPin(then: () => void): void {
  setForSettings({ reason: 'pinToChange', right: () => { setForSettings(null); then(); }, back: () => setForSettings(null) });
}

let loadedAt = 0;
/** Favourites and the order may have been changed in Telekom's own app. */
function refreshChannels(): void {
  if (Date.now() - loadedAt < 5 * 60000 || !channels().length) return;
  loadedAt = Date.now();
  api.channels().then(setChannels, (e: Error) => log('channels: ' + e.message));
}
/** Shows a change at once, and takes it back if Telekom does not accept it. */
function change(list: Channel[], save: Promise<object>): void {
  const before = channels().map((c) => ({ ...c }));
  setChannels(list.map((c) => ({ ...c })));
  save.catch((e: Error) => { log('not saved: ' + e.message); setChannels(before); setMessage('notSaved'); });
}
export function setFavourite(channel: Channel, on: boolean): void {
  change(channels().map((c) => (c.id === channel.id ? { ...c, favourite: on } : c)), api.favourite(channel.id, on));
}
export function moveChannel(list: Channel[], id: string, before: string | null): void { change(list, api.move(id, before)); }

/** Programmes watched in part, on any of the account's devices. */
export const [positions, setPositions] = createSignal<Position[]>([]);
export function loadPositions(): void { api.positions().then((list) => setPositions(list.sort((a, b) => b.end - a.end)), (e: Error) => log('positions: ' + e.message)); }
/** Where to go on in a programme; null for its beginning. */
export function leftAt(channel: string, start: number): number | null {
  const p = positions().find((x) => x.channel === channel && x.start === start);
  return p && p.seconds > 60 && p.seconds < p.runtime - 60 ? p.start + p.seconds * 1000 : null;
}
export function forgetPosition(p: Position): void {
  setPositions(positions().filter((x) => x.id !== p.id));
  api.forgetPosition(p.id).catch((e: Error) => { log('not forgotten: ' + e.message); setMessage('notSaved'); loadPositions(); });
}
export function goOnWith(p: Position): void {
  const channel = channels().find((c) => c.id === p.channel);
  if (!channel) return;
  const programme: Programme = { id: p.programme, start: p.start, end: p.end, title: p.title, catchup: true, restart: true };
  setMenu(null);
  play(channel, programme, leftAt(p.channel, p.start));
}

/** Shows what is on a channel now. */
export function watchLive(channel: Channel): void {
  setMenu(null);
  if (channel.id !== current()?.id || behind()) play(channel);
}
export async function logout(): Promise<void> {
  quit();
  try { await api.logout(); } catch (e) { log('logout: ' + (e as Error).message); return void setProblem({ ...explain(e), retrying: false }); }
  setChannels([]);
  setPositions([]);
  login();
}

function login(): void { batch(() => { setMenu(null); closeControls(); setLoggingIn(true); }); }

/** Loads the channels and goes on with the last one, unless it plays already. */
export async function enter(): Promise<void> {
  try {
    const s = await api.status();
    if (!s.loggedIn) {
      if (current()) quit();
      return login();
    }
    const list = await api.channels();
    loadedAt = Date.now();
    void loadOnAir();
    loadPin();
    batch(() => { setChannels(list); setLoggingIn(false); if (!current()) setProblem(null); });
    const playing = current();
    if (playing && list.some((c) => c.id === playing.id)) return;
    if (playing) quit(); // no longer in the subscription
    if (!list.length) return void setProblem({ text: 'noChannels', kind: 'final', retrying: false });
    const last = list.find((c) => c.id === lastChannel.get());
    if (last) play(last); else setMenu('channels');
  } catch (e) {
    const p = explain(e);
    log('start: ' + (e as Error).message);
    // A channel that is on its way tells of its own trouble.
    batch(() => { if (!current() || p.needLogin) setProblem({ ...p, retrying: !p.needLogin }); if (p.needLogin) login(); });
    // The TV's network is often not up yet when it has just been turned on.
    if (!p.needLogin && !loggingIn()) setTimeout(enter, 5000);
  }
}

export async function begin(video: HTMLVideoElement): Promise<void> {
  const starting = startService();
  starting.catch(() => undefined); // looked at below
  try { await startWatching(video, () => setBanner(true), login); } catch (e) {
    log('player: ' + (e as Error).message);
    return void setProblem({ ...explain(e), retrying: false });
  }
  startClock();
  // The last channel starts as soon as the service is there, with the list as it was last.
  const known = knownChannels(), last = known.find((c) => c.id === lastChannel.get());
  if (last) { setChannels(known); play(last); }
  // The rest keeps the service busy for most of a second, so the picture goes first.
  const shown = !last ? Promise.resolve() : new Promise<void>((done) => {
    setTimeout(done, 4000);
    createRoot((dispose) => createEffect(() => { if (picture() || problem() || locked()) { done(); dispose(); } }));
  });
  try { setStatus(await starting); } catch (e) {
    if (current()) quit();
    return void setProblem({ text: 'errorService', kind: 'final', retrying: false });
  }
  if (status()!.loggedIn) await shown;
  // Once a channel plays, the ones that may come next are looked up.
  const likely = () => {
    const list = channels(), at = list.findIndex((c) => c.id === current()?.id), before = previous();
    if (at < 0 || list.length < 2 || !picture()) return;
    [list[(at + 1) % list.length], list[(at - 1 + list.length) % list.length], list[(at + 2) % list.length], before].forEach((c) => { if (c) prepare(c); });
  };
  let soon = 0;
  createRoot(() => createEffect(on([current, picture], () => { clearTimeout(soon); if (picture()) soon = window.setTimeout(likely, 300); })));
  setInterval(likely, 4 * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshChannels(); void loadOnAir(); } });
  await enter();
}

function step(by: number): void {
  const list = channels(), at = list.findIndex((c) => c.id === current()?.id);
  const next = list[(at + by + list.length) % list.length];
  if (next) play(next);
}

export function playPrevious(): void { const channel = previous(); if (channel) play(channel); }

let typing = 0;
function digit(d: string): void {
  const number = (typedDigits() + d).slice(-4);
  setTyped(number);
  clearTimeout(typing);
  typing = window.setTimeout(() => {
    const channel = number === '0' ? previous() : channels().find((c) => c.number === Number(number));
    setTyped('');
    if (channel) { setMenu(null); play(channel); }
  }, 1500);
}

export function closeMenu(): void {
  if (menu() !== 'channels') setMenu('channels');
  else if (current()) setMenu(null);
  else leave();
}
export function openMenu(): void { refreshChannels(); void loadOnAir(); loadPositions(); batch(() => { closeControls(); setMenu('channels'); }); }
export function closeControls(): void { batch(() => { setPicker(null); setControls(null); }); }

/** Sees every use of the remote first. True: it did its work here and goes no further. */
export function onUse(): boolean {
  if (sleepSoon()) { sleepIn(null); return true; }
  if (controls()) setControls(true);
  return false;
}

/** The keys that the open screen does not use itself. */
export function onKey(key: Key, layered: boolean): void {
  if (loggingIn() || !channels().length) { if (key === 'back') leave(); return; }
  if (key === 'channelUp') return step(1);
  if (key === 'channelDown') return step(-1);
  if (/^\d$/.test(key)) return digit(key);
  if (key === 'play' || key === 'pause' || key === 'playPause') { hold(key === 'playPause' ? !paused() : key === 'pause'); return setControls(true); }
  if (key === 'stop') return hold(true);
  if (key === 'rewind' || key === 'forward' || (!layered && (key === 'left' || key === 'right') && (behind() || paused()))) {
    wind(key === 'rewind' || key === 'left' ? -1 : 1);
    if (!menu()) setControls(true);
    return;
  }
  if (layered) return;
  if (locked() && key === 'ok') return void setLeftClosed(null);
  if (key === 'back') return leave();
  if (key === 'ok' || key === 'right') return setControls(true);
  openMenu();
}

/** A click beside everything: closes what is open, or shows the buttons. */
export function onPictureClick(): void {
  if (loggingIn() || !channels().length) return;
  if (locked() && !menu()) return void setLeftClosed(null);
  if (menu()) { if (current()) setMenu(null); } else if (controls()) closeControls(); else setControls(true);
}
