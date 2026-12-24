// What is on screen, and what the remote does while watching.
import { batch, createSignal } from 'solid-js';
import type { Channel, Status } from '../../shared/api';
import { api, leave, log, startService } from './api';
import type { Key } from './nav';
import { createPlayer, explain, type Player, type Problem } from './player';
import { lastChannel } from './settings';

export type Menu = 'channels' | 'settings';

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
export const [current, setCurrent] = createSignal<Channel | null>(null);
/** Picture size of the current channel; null while it starts. */
export const [picture, setPicture] = createSignal<string | null>(null);
export const [problem, setProblem] = fading<Omit<Problem, 'needLogin'>>(12000);
export const [banner, setBanner] = fading<true>(5000);
const [typedDigits, setTyped] = createSignal('');
export const typed = typedDigits;

let player: Player | null = null;

function show(p: Problem): void {
  batch(() => { setProblem(p); if (p.needLogin) { setMenu(null); setLoggingIn(true); } });
}

export async function play(channel: Channel): Promise<void> {
  lastChannel.set(channel.id);
  batch(() => { setCurrent(channel); setPicture(null); setProblem(null); setBanner(true); });
  try {
    const size = await player!.start(channel);
    if (size !== null) batch(() => { setPicture(size); setBanner(true); });
  } catch (e) { batch(() => { setBanner(null); show(explain(e)); }); }
}

/** Loads the channels and goes on with the last one. */
export async function enter(): Promise<void> {
  try {
    const s = await api.status();
    if (!s.loggedIn) return void setLoggingIn(true);
    const list = await api.channels();
    batch(() => { setChannels(list); setLoggingIn(false); });
    if (!list.length) return setProblem({ text: 'noChannels' });
    const last = list.find((c) => c.id === lastChannel.get());
    if (last) await play(last); else setMenu('channels');
  } catch (e) {
    log('start: ' + (e as Error).message);
    show(explain(e));
  }
}

export async function begin(video: HTMLVideoElement): Promise<void> {
  try { setStatus(await startService()); } catch (e) { return setProblem({ text: 'errorService' }); }
  try { player = await createPlayer(video, show); } catch (e) { log('player: ' + (e as Error).message); return show(explain(e)); }
  // In the background: free the stream slot; on return, start again.
  document.addEventListener('visibilitychange', () => {
    const channel = current();
    if (!channel) return;
    if (document.hidden) player!.stop(); else void play(channel);
  });
  await enter();
}

function step(by: number): void {
  const list = channels(), at = list.findIndex((c) => c.id === current()?.id);
  const next = list[(at + by + list.length) % list.length];
  if (next) void play(next);
}

let typing = 0;
function digit(d: string): void {
  const number = (typedDigits() + d).slice(-4);
  setTyped(number);
  clearTimeout(typing);
  typing = window.setTimeout(() => {
    const channel = channels().find((c) => c.number === Number(number));
    setTyped('');
    if (channel) { setMenu(null); void play(channel); }
  }, 1500);
}

export function closeMenu(): void {
  if (menu() === 'settings') setMenu('channels');
  else if (current()) setMenu(null);
  else leave();
}

/** The keys that the open screen does not use itself. */
export function onKey(key: Key, layered: boolean): void {
  if (loggingIn() || !channels().length) { if (key === 'back') leave(); return; }
  if (key === 'channelUp') return step(1);
  if (key === 'channelDown') return step(-1);
  if (/^\d$/.test(key)) return digit(key);
  if (layered) return;
  if (key === 'back') return leave();
  if (key === 'right') return setBanner(true);
  setMenu('channels');
}
