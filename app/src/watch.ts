// Watching a channel: starting it, going on after trouble, and the sleep timer.
import { batch, createSignal } from 'solid-js';
import type { Channel } from '../../shared/api';
import { log } from './api';
import { createPlayer, explain, type Player, type Track, type Tracks } from './player';
import { type Problem, retryDelay, Watchdog } from './recover';
import { lastChannel } from './settings';

const SETTLED = 60000; // this long without trouble, and earlier failures no longer count
const STILL = 4000; // a picture standing still this long needs an explanation
const MINUTE = 60000;

export const [current, setCurrent] = createSignal<Channel | null>(null);
export const [previous, setPrevious] = createSignal<Channel | null>(null);
/** Picture size of the current channel; null while it starts. */
export const [picture, setPicture] = createSignal<string | null>(null);
/** Stays until playback works again or another channel is chosen. */
export const [problem, setProblem] = createSignal<(Problem & { retrying: boolean }) | null>(null);
export const [tracks, setTracks] = createSignal<Tracks>({ audio: [], subtitles: [] });
/** When to stop, in milliseconds since 1970. */
export const [sleepAt, setSleepAt] = createSignal<number | null>(null);
export const [now, setNow] = createSignal(Date.now());

let player: Player | null = null;
let retry = 0, failures = 0, started = 0;
let running = false; // the picture should be moving
let failing = false; // this start has already failed: later errors belong to the same trouble
let changed: () => void = () => undefined;
let loggedOut: () => void = () => undefined;

function fail(p: Problem): void {
  if (failing) return;
  failing = true;
  running = false;
  const delay = retryDelay(p.kind, failures++);
  if (delay === null) player!.stop(); else retry = window.setTimeout(attempt, delay * 1000);
  log(`trouble: ${p.text} ${p.code || ''}, ` + (delay === null ? 'giving up' : `again in ${delay} s`));
  batch(() => {
    setProblem({ ...p, retrying: delay !== null });
    if (p.needLogin) loggedOut();
  });
}

async function attempt(): Promise<void> {
  const channel = current();
  clearTimeout(retry);
  retry = 0;
  if (!channel) return;
  failing = running = false;
  try {
    const size = await player!.start(channel);
    if (size === null) return;
    started = Date.now();
    running = !failing;
    if (running) batch(() => { setPicture(size); setProblem(null); changed(); });
  } catch (e) { fail(explain(e)); }
}

/** Opens the current channel again, such as after a changed setting. */
export function restart(): void {
  if (!current()) return;
  failures = 0;
  setPicture(null);
  void attempt();
}

export function play(channel: Channel): void {
  const before = current();
  lastChannel.set(channel.id);
  failures = 0;
  batch(() => {
    if (before && before.id !== channel.id) setPrevious(before);
    setCurrent(channel);
    setPicture(null);
    setProblem(null);
    setTracks({ audio: [], subtitles: [] });
    changed();
  });
  void attempt();
}

export function chooseAudio(track: Track): void { player!.chooseAudio(track.id); }
export function chooseSubtitles(track: Track | null): void { player!.chooseSubtitles(track && track.id); }
export function sleepIn(minutes: number | null): void { batch(() => { setNow(Date.now()); setSleepAt(minutes === null ? null : Date.now() + minutes * MINUTE); }); }
/** The last minute, when any key keeps the TV on. */
export const sleepSoon = (): boolean => { const at = sleepAt(); return at !== null && at - now() <= MINUTE; };
/** Minutes left on the sleep timer. */
export const sleepLeft = (): number | null => { const at = sleepAt(); return at === null ? null : Math.max(1, Math.ceil((at - now()) / MINUTE)); };

function pause(): void {
  clearTimeout(retry);
  retry = 0;
  running = false;
  failing = true; // errors from the stream being closed are no news
  player!.stop();
}

/** `onChange` runs when a channel is chosen or starts; `onLogin` when Telekom asks to log in again. */
export async function startWatching(video: HTMLVideoElement, onChange: () => void, onLogin: () => void): Promise<void> {
  changed = onChange;
  loggedOut = onLogin;
  player = await createPlayer(video, { failed: fail, tracksChanged: () => {
    if (!player) return;
    setTracks(player.tracks());
    if (running) setPicture(player.size());
  } });

  const watchdog = new Watchdog();
  setInterval(() => {
    const time = Date.now();
    if (sleepAt() !== null) {
      setNow(time);
      if (time >= sleepAt()!) { setSleepAt(null); log('sleep timer'); pause(); setCurrent(null); return window.close(); }
    }
    const state = watchdog.check(time, video.currentTime, running && !document.hidden);
    if (state !== 'fine') {
      log(`picture ${state}: starting again`);
      setPicture(null);
      void attempt();
    } else if (running && watchdog.still > STILL && !problem()) setProblem({ text: 'stalled', kind: 'network', retrying: true });
    else if (running && !watchdog.still && problem()) setProblem(null);
    // Full HD streams have an end some hours ahead.
    const until = player!.until();
    if (running && until && time > until - 5 * MINUTE) { log('stream window ends: opening again'); restart(); }
    if (running && failures && time - started > SETTLED) failures = 0;
  }, 1000);
  window.addEventListener('online', () => { if (retry) void attempt(); });
  // In the background: free the stream slot; on return, start again.
  document.addEventListener('visibilitychange', () => {
    if (!current()) return;
    if (document.hidden) pause(); else { failures = 0; setPicture(null); setProblem(null); void attempt(); }
  });
}
