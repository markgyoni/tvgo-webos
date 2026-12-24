// What is on screen, and what the remote does while watching.
import { batch, createSignal } from 'solid-js';
import type { Channel, Status } from '../../shared/api';
import { api, leave, log, startService } from './api';
import type { Key } from './nav';
import { explain } from './player';
import { lastChannel } from './settings';
import { current, play, previous, setProblem, sleepIn, sleepSoon, startWatching } from './watch';

export type Menu = 'channels' | 'settings';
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
export const [channels, setChannels] = createSignal<Channel[]>([]);
export const [loggingIn, setLoggingIn] = createSignal(false);
export const [menu, setMenu] = createSignal<Menu | null>(null);
/** The channel's name and number, shown for a moment. */
export const [banner, setBanner] = fading<true>(5000);
/** The same with buttons; stays while they are used. */
export const [controls, setControls] = fading<true>(10000);
export const [picker, setPicker] = createSignal<Picker | null>(null);
const [typedDigits, setTyped] = createSignal('');
export const typed = typedDigits;

function login(): void { batch(() => { setMenu(null); closeControls(); setLoggingIn(true); }); }

/** Loads the channels and goes on with the last one. */
export async function enter(): Promise<void> {
  try {
    const s = await api.status();
    if (!s.loggedIn) return login();
    const list = await api.channels();
    batch(() => { setChannels(list); setLoggingIn(false); setProblem(null); });
    if (!list.length) return void setProblem({ text: 'noChannels', kind: 'final', retrying: false });
    const last = list.find((c) => c.id === lastChannel.get());
    if (last) play(last); else setMenu('channels');
  } catch (e) {
    const p = explain(e);
    log('start: ' + (e as Error).message);
    batch(() => { setProblem({ ...p, retrying: !p.needLogin }); if (p.needLogin) login(); });
    // The TV's network is often not up yet when it has just been turned on.
    if (!p.needLogin && !loggingIn()) setTimeout(enter, 5000);
  }
}

export async function begin(video: HTMLVideoElement): Promise<void> {
  try { setStatus(await startService()); } catch (e) { return void setProblem({ text: 'errorService', kind: 'final', retrying: false }); }
  try { await startWatching(video, () => setBanner(true), login); } catch (e) {
    log('player: ' + (e as Error).message);
    return void setProblem({ ...explain(e), retrying: false });
  }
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
  if (menu() === 'settings') setMenu('channels');
  else if (current()) setMenu(null);
  else leave();
}
export function openMenu(): void { batch(() => { closeControls(); setMenu('channels'); }); }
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
  if (layered) return;
  if (key === 'back') return leave();
  if (key === 'ok' || key === 'right') return setControls(true);
  openMenu();
}

/** A click beside everything: closes what is open, or shows the buttons. */
export function onPictureClick(): void {
  if (loggingIn() || !channels().length) return;
  if (menu()) { if (current()) setMenu(null); } else if (controls()) closeControls(); else setControls(true);
}
