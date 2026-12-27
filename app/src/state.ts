// What is on screen, and what the remote does while watching.
import { batch, createEffect, createMemo, createRoot, createSignal, on } from 'solid-js';
import { createStore, reconcile } from 'solid-js/store';
import type { Channel, Position, Programme, Status } from '../../shared/api';
import { api, leave, log, startService } from './api';
import { adNow, skipAd } from './ads';
import type { Text } from './i18n';
import type { Key } from './nav';
import { loadPin } from './lock';
import { loadOnAir, startClock } from './onair';
import { ALL, beside, byNumber, FAVOURITES, type Lineup, members, moved } from './lineup';
import { explain } from './player';
import { bannerTime, channelsNote, hiddenNote, isList, keep, lastChannel, listIn, pairs, startIn } from './settings';
import { placeForNew } from '../../shared/order';
import { onlyHd, shortName, twins } from './twins';
import { behind, current, hold, locked, paused, picture, play, prepare, previous, problem, quit, setProblem, sleepIn, sleepSoon, startWatching, unlock, wind } from './watch';

export type Menu = 'channels' | 'guide' | 'continue' | 'series' | 'search' | 'settings';
export type Picker = 'audio' | 'subtitles' | 'sleep';

/** A signal that goes back to empty after a while. */
function fading<T>(ms: () => number) {
  const [value, set] = createSignal<T | null>(null);
  let timer = 0;
  return [value, (v: T | null) => {
    clearTimeout(timer);
    set(() => v);
    if (v !== null) timer = window.setTimeout(() => set(null), ms());
  }] as const;
}

export const [status, setStatus] = createSignal<Status | null>(null);
// A store, so that a changed channel or order redraws only what changed.
const [store, setStore] = createStore<{ channels: Channel[] }>({ channels: [] });
/** The channels to show, by Telekom's numbers. */
export const channels = (): Channel[] => store.channels;
const [favouriteIds, setFavouriteIds] = createSignal<string[]>([]);
/** Of those the favourites, in the viewer's own order. */
const favourites = createRoot(() => createMemo(() => favouriteIds().map((id) => store.channels.find((c) => c.id === id)!).filter(Boolean)));
let everyone: Channel[] = [];
/** All of the subscription, as Telekom names them and in the account's order, which is that of the favourites. */
export const allChannels = (): Channel[] => everyone;
const named = () => (pairs() === 'hd' ? onlyHd(everyone) : everyone.map((c) => ({ ...c })));
// The channels the viewer has hidden. Telekom knows nothing of it.
const isId = (id: string) => typeof id === 'string';
let hidden = listIn(hiddenNote.get(), isId);
let gone = new Set<string>();
/** Whether a channel was hidden, by itself or with its HD twin. */
export const away = (id: string): boolean => gone.has(id);
const [hiddenChannels, setHiddenChannels] = createSignal<Channel[]>([], { equals: (a, b) => a.length === b.length && a.every((c, i) => c.id === b[i]!.id && c.name === b[i]!.name) });
export { hiddenChannels };
function arrange(): void {
  const list = named(), sorted = byNumber(list);
  gone = new Set(hidden);
  if (hidden.length && pairs() === 'hd') twins(everyone).forEach((twin, id) => { if (gone.has(twin.id)) gone.add(id); });
  if (sorted.every((c) => gone.has(c.id))) gone = new Set(); // without channels there is no app
  batch(() => {
    setStore('channels', reconcile(sorted.filter((c) => !gone.has(c.id)), { key: 'id' }));
    setFavouriteIds(list.filter((c) => c.favourite && !gone.has(c.id)).map((c) => c.id));
    setHiddenChannels(sorted.filter((c) => gone.has(c.id)));
  });
}
export function hideChannel(id: string, on: boolean): void {
  if (on && channels().length < 2) return; // without channels there is no app
  setHidden(hidden.filter((x) => x !== id).concat(on ? id : []));
}
function setHidden(ids: string[]): void {
  hidden = ids;
  hiddenNote.set(JSON.stringify(hidden));
  arrange();
}
keep('hidden', { name: 'hiddenChannels', valid: (v) => isList(v, isId), get: () => JSON.stringify(hidden), set: (v) => setHidden(listIn(v, isId)) });
function setChannels(list: Channel[]): void {
  everyone = list;
  channelsNote.set(JSON.stringify(list));
  arrange();
}
createRoot(() => createEffect(on(pairs, arrange, { defer: true })));
/** A channel by its id, also one that is not shown: something may have been begun on it elsewhere. */
export function findChannel(id: string | undefined): Channel | undefined {
  const shown = channels().find((c) => c.id === id), hidden = shown ? undefined : everyone.find((c) => c.id === id);
  return shown || (hidden && { ...hidden, name: shortName(hidden.name) });
}
/** The one to play for a channel: itself, or its HD twin; also when it is hidden. */
function playable(of: Channel | undefined): Channel | undefined {
  return shownFor(of) || findChannel((of && pairs() === 'hd' && twins(everyone).get(of.id)?.id) || of?.id);
}
/** The one that is shown for a channel: itself, or its HD twin. */
function shownFor(of: Channel | undefined): Channel | undefined {
  if (!of) return undefined;
  const twin = twins(everyone).get(of.id);
  return channels().find((c) => c.id === of.id) || (twin && channels().find((c) => c.id === twin.id));
}
const knownChannels = (): Channel[] => listIn<Channel>(channelsNote.get(), (c) => !!c.id && !!c.name && Array.isArray(c.genres));
const lineup = (): Lineup => ({ channels: channels(), favourites: favourites(), hidden: hiddenChannels() });
export const channelsOf = (category: string): Channel[] => members(category, lineup());
/** The category looked at in the channel list. */
export const [category, setCategory] = createSignal<string>(startIn() === 'favourites' ? FAVOURITES : ALL);
/** The one that the channel buttons go round in: where the channel was chosen. */
const [chosenRound, setRound] = createSignal<string>(category());
/** A category that has become empty counts as all. */
export const round = (): string => (channelsOf(chosenRound()).length ? chosenRound() : ALL);
/** A channel's place in a list, by itself or with its HD twin. */
function placeIn(list: Channel[], of: Channel): number {
  const at = list.findIndex((c) => c.id === of.id), twin = at < 0 && pairs() === 'hd' ? twins(everyone).get(of.id) : undefined;
  return twin ? list.findIndex((c) => c.id === twin.id) : at;
}
/** The number to show for the channel that plays: the viewer's own among the favourites. */
export function numberOf(channel: Channel): { number: number; own: boolean } {
  const at = round() === FAVOURITES ? placeIn(favourites(), channel) : -1;
  return at < 0 ? { number: channel.number, own: false } : { number: at + 1, own: true };
}
/** Plays a channel chosen outside the channel list: the category stays if the channel is in it. */
export function tune(channel: Channel, programme: Programme | null = null, at: number | null = null): void {
  batch(() => {
    if (placeIn(channelsOf(round()), channel) < 0) setRound(ALL);
    play(channel, programme, at);
  });
}
/** Plays a channel chosen in a category, and stays in that one. */
export function choose(channel: Channel, from: string): void {
  batch(() => {
    setRound(from);
    setMenu(null);
    if (channel.id !== current()?.id) play(channel); else setBanner(true);
  });
}
/** A short message, shown for a moment. */
export const [message, setMessage] = fading<Text>(() => 5000);
export const [loggingIn, setLoggingIn] = createSignal(false);
export const [menu, setMenu] = createSignal<Menu | null>(null);
/** The channel's name and number, shown for a moment. */
export const [banner, setBanner] = fading<true>(() => Number(bannerTime()) * 1000);
/** The same with buttons; stays while they are used. */
export const [controls, setControls] = fading<true>(() => 10000);
export const [picker, setPicker] = createSignal<Picker | null>(null);
const [typedDigits, setTyped] = createSignal('');
export const typed = typedDigits;
/** The page with the TV's abilities is open. */
export const [checking, setChecking] = createSignal(false);
/** The card shown while watching is being given its place and size. */
export const [adjusting, setAdjusting] = createSignal(false);
/** The page for exporting and importing settings is open. */
export const [transferring, setTransferring] = createSignal(false);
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
  const before = everyone;
  setChannels(list);
  save.catch((e: Error) => { log('not saved: ' + e.message); setChannels(before); setMessage('notSaved'); });
}
export function setFavourite(channel: Channel, on: boolean): void {
  const list = everyone.map((c) => (c.id === channel.id ? { ...c, favourite: on } : c));
  // The service puts it there on the account too.
  const before = on ? placeForNew(list.map((c) => c.id), list.filter((c) => c.favourite).map((c) => c.id), channel.id) : undefined;
  change(before === undefined ? list : moved(list, channel.id, before), api.favourite(channel.id, on));
}
/** Gives a favourite another place among the favourites, counted from zero. */
export function moveFavourite(id: string, to: number): void {
  const rest = favourites().filter((c) => c.id !== id).map((c) => c.id), next = rest[to];
  const before = next || placeForNew(everyone.map((c) => c.id), rest, id);
  if (before !== undefined) change(moved(everyone, id, before), api.move(id, before));
}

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
  const channel = findChannel(p.channel);
  if (!channel) return;
  const programme: Programme = { id: p.programme, start: p.start, end: p.end, title: p.title, catchup: true, restart: true };
  setMenu(null);
  tune(channel, programme, leftAt(p.channel, p.start));
}

/** Shows what is on a channel now. */
export function watchLive(channel: Channel): void {
  setMenu(null);
  if (channel.id !== current()?.id || behind()) tune(channel);
}
export async function logout(): Promise<void> {
  quit();
  try { await api.logout(); } catch (e) { log('logout: ' + (e as Error).message); return void setProblem({ ...explain(e), retrying: false }); }
  setChannels([]);
  setRound(startIn() === 'favourites' ? FAVOURITES : ALL);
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
    const last = playable(list.find((c) => c.id === lastChannel.get()));
    if (last) play(last); else batch(() => { setCategory(round()); setMenu('channels'); });
  } catch (e) {
    const p = explain(e);
    log('start: ' + (e as Error).message);
    // A channel that is on its way tells of its own trouble.
    batch(() => { if (!current() || p.needLogin) setProblem({ ...p, retrying: !p.needLogin }); if (p.needLogin) login(); });
    // The TV's network is often not up yet when it has just been turned on.
    if (!p.needLogin && !loggingIn()) setTimeout(enter, 5000);
  }
}

export async function begin(video: HTMLVideoElement, captions: HTMLElement): Promise<void> {
  const starting = startService();
  starting.catch(() => undefined); // looked at below
  try { await startWatching(video, captions, () => setBanner(true), login); } catch (e) {
    log('player: ' + (e as Error).message);
    return void setProblem({ ...explain(e), retrying: false });
  }
  startClock();
  // The last channel starts as soon as the service is there, with the list as it was last.
  const known = knownChannels();
  if (known.length) setChannels(known);
  const last = playable(known.find((c) => c.id === lastChannel.get()));
  if (last) play(last);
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
    if (!current() || channels().length < 2 || !picture()) return;
    [ahead(1), ahead(-1), ahead(2), previous()].forEach((c) => { if (c) prepare(c); });
  };
  let soon = 0;
  createRoot(() => createEffect(on([current, picture], () => { clearTimeout(soon); if (picture()) soon = window.setTimeout(likely, 300); })));
  setInterval(likely, 4 * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshChannels(); void loadOnAir(); } });
  await enter();
}

/** The channel that many places on in the category. */
function ahead(by: number): Channel | undefined {
  const list = channelsOf(round()), from = current();
  return beside(list, from ? placeIn(list, from) : 0, by, from ? from.number : 0, round() === FAVOURITES);
}
function step(by: number): void {
  const next = ahead(by);
  if (next && next.id !== current()?.id) play(next); else setBanner(true); // the only one
}

export function playPrevious(): void { const channel = previous(); if (channel) tune(channel); }

let typing = 0;
/** Among the favourites their own numbers come first: the one that is typed now. */
export const typedOwn = (): Channel | undefined => (round() === FAVOURITES ? favourites()[Number(typed()) - 1] : undefined);
function digit(d: string): void {
  const number = (typedDigits() + d).slice(-4);
  setTyped(number);
  clearTimeout(typing);
  typing = window.setTimeout(() => {
    const own = typedOwn(), n = Number(number);
    const channel = number === '0' ? previous() : own || channels().find((c) => c.number === n) || playable(everyone.find((c) => c.number === n));
    setTyped('');
    if (channel) { setMenu(null); tune(channel); }
  }, 1500);
}

export function closeMenu(): void {
  if (menu() !== 'channels') setMenu('channels');
  else if (current()) setMenu(null);
  else leave();
}
export function openMenu(): void { refreshChannels(); void loadOnAir(); loadPositions(); batch(() => { closeControls(); setCategory(round()); setMenu('channels'); }); }
export function closeControls(): void { batch(() => { setPicker(null); setControls(null); }); }

// Two minutes after the last key the TV puts its screen saver over everything but a picture that fills the screen.
// With the menu open that leaves the small picture alone on black, so the menu closes before that.
const LEFT_ALONE = 90000;
/** The remote lies still while the phone is in use; the screen saver may come, but the page has to stay. */
const AT_THE_PHONE = 10 * 60000;
let used = Date.now();
export function watchForQuiet(): void {
  setInterval(() => {
    if (document.hidden) used = Date.now();
    if (!menu() || picture() === null || paused() || Date.now() - used < (transferring() ? AT_THE_PHONE : LEFT_ALONE)) return;
    log('menu left alone: back to the picture');
    batch(() => { setQuestion(null); setForSettings(null); setChecking(false); setTransferring(false); setAdjusting(false); setMenu(null); });
  }, 5000);
}

/** Sees every use of the remote first. True: it did its work here and goes no further. */
export function onUse(): boolean {
  used = Date.now();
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
  if (key === 'ok' && adNow() && !paused()) return skipAd();
  if (key === 'ok' || key === 'right') return setControls(true);
  openMenu();
}

/** A click beside everything: closes what is open, or shows the buttons. */
export function onPictureClick(): void {
  if (loggingIn() || !channels().length) return;
  if (locked() && !menu()) return void setLeftClosed(null);
  if (menu()) { if (current()) setMenu(null); } else if (controls()) closeControls(); else setControls(true);
}
