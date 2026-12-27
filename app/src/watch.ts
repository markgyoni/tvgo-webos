// Watching a channel: starting it, going on after trouble, and the sleep timer.
import { batch, createEffect, createRoot, createSignal, on } from 'solid-js';
import type { Channel, Programme } from '../../shared/api';
import { api, log } from './api';
import { canLock, isLocked, open } from './lock';
import { airing, clock, loadOnAir } from './onair';
import { createPlayer, explain, type Player, type Spot, type Track, type Tracks } from './player';
import { type Problem, retryDelay, Watchdog } from './recover';
import { audioWish, lastChannel, subtitleWish } from './settings';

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
/** The programme that is played from its beginning; null for what is on. */
export const [replaying, setReplaying] = createSignal<Programme | null>(null);
export const [paused, setPaused] = createSignal(false);
/** Where the picture is; looked at every second. */
export const [spot, setSpot] = createSignal<Spot | null>(null);
/** Where winding is going to, until the picture is there. */
export const [target, setTarget] = createSignal<number | null>(null);
/** What the parental lock keeps from playing: the current channel's programme that began then. */
export const [locked, setLocked] = createSignal<{ start: number } | null>(null);
export const [now, setNow] = createSignal(Date.now());

let player: Player | null = null;
let retry = 0, failures = 0, started = 0, attempts = 0;
let running = false; // the picture should be moving
let failing = false; // this start has already failed: later errors belong to the same trouble
let position: number | null = null; // where to go on after trouble, in a programme that is replayed
let savedAt = 0;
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

/** What is about to play, with its rating. */
async function programmeOf(channel: Channel, replay: Programme | null): Promise<Programme | undefined> {
  if (!replay) {
    if (!airing(channel.id, Date.now())) await loadOnAir();
    return airing(channel.id, Date.now());
  }
  if (replay.rating) return replay;
  // One from the list of positions says nothing about its rating.
  return api.guide(replay.start, replay.start + 1).then((d) => d[channel.id]?.find((p) => p.start === replay.start) || replay, () => replay);
}
function lock(programme: Programme | undefined): void {
  halt();
  batch(() => { setLocked({ start: programme?.start || 0 }); setSpot(null); setPicture(''); setProblem(null); });
}
/** The PIN was right. */
export function unlock(): void {
  const channel = current(), l = locked();
  if (!channel || !l) return;
  open(channel, l.start);
  setPicture(null);
  void attempt();
}

async function attempt(): Promise<void> {
  const channel = current(), replay = replaying(), mine = ++attempts;
  clearTimeout(retry);
  retry = 0;
  if (!channel) return;
  failing = running = false;
  if (canLock(channel)) {
    const programme = await programmeOf(channel, replay);
    if (mine !== attempts) return;
    if (isLocked(channel, programme)) return lock(programme);
  }
  setLocked(null);
  try {
    const size = await player!.start(channel, replay && { programme: replay, at: position ?? replay.start });
    if (size === null) return;
    started = Date.now();
    running = !failing;
    if (paused()) player!.pause();
    if (running) batch(() => { setPicture(size); setProblem(null); changed(); });
  } catch (e) { fail(explain(e)); }
}

/** Looks up what a channel's start needs, so that it starts faster. */
export function prepare(channel: Channel): void { if (player && !document.hidden && channel.id !== current()?.id) player.prepare(channel); }

/** Opens the current channel again, such as after a changed setting. */
export function restart(): void {
  if (!current()) return;
  failures = 0;
  setPicture(null);
  void attempt();
}

const SAVE_EVERY = 30000, NOT_YET = 60;
/** Tells Telekom how far a finished programme was watched. Its first minute does not count: that is only a look. */
function savePosition(): void {
  const programme = replaying(), channel = current(), s = spot();
  savedAt = Date.now();
  if (!programme || !channel || !s || programme.end > savedAt || (s.at - s.from) / 1000 < NOT_YET) return;
  api.savePosition({ channel: channel.id, programme: programme.id, start: programme.start, end: programme.end, seconds: (s.at - s.from) / 1000, runtime: (s.to - s.from) / 1000 })
    .catch((e: Error) => log('position not saved: ' + e.message));
}

/** Plays a channel, or one of its programmes from its beginning or from a time in it. */
export function play(channel: Channel, programme: Programme | null = null, at: number | null = null): void {
  const before = current();
  savePosition();
  position = at;
  clearTimeout(landing);
  lastChannel.set(channel.id);
  failures = 0;
  batch(() => {
    if (before && before.id !== channel.id) setPrevious(before);
    setCurrent(channel);
    setReplaying(programme);
    setPaused(false);
    setSpot(null);
    setTarget(null);
    setPicture(null);
    setProblem(null);
    setLocked(null);
    setTracks({ audio: [], subtitles: [] });
    changed();
  });
  void attempt();
}

/** The programme in the picture. */
export function showing(): Programme | undefined {
  const channel = current(), at = spot()?.at, replay = replaying();
  if (!channel || (replay && (at === undefined || at < replay.end || replay.end <= Date.now()))) return replay || undefined;
  return airing(channel.id, at ?? clock());
}
/** Behind what is on now, by more than the usual delay. */
export const behind = (): boolean => { const s = spot(); return !!replaying() || (!!s && s.to - s.at > 30000); };

export function hold(on: boolean): void {
  if (!current() || locked() || on === paused()) return;
  setPaused(on);
  if (on) { player!.pause(); savePosition(); return; }
  const until = player!.until();
  if (until && Date.now() > until) restart(); else player!.resume();
}

let landing = 0, steps = 0;
function land(): void {
  const to = target();
  if (to === null) return;
  player!.seek(to);
  position = to;
  setTarget(null);
  look();
}
export function seek(at: number): void { const s = spot(); if (s) { clearTimeout(landing); setTarget(Math.max(s.from, Math.min(s.to, at))); land(); } }
/** Winds, further with each press in a row; the picture follows when the presses stop. */
export function wind(direction: 1 | -1): void {
  const s = spot();
  if (!s) return;
  steps = target() === null ? 0 : steps + 1;
  const by = steps < 6 ? 10 : steps < 18 ? 30 : 120;
  setTarget(Math.max(s.from, Math.min(s.to, (target() ?? s.at) + direction * by * 1000)));
  clearTimeout(landing);
  landing = window.setTimeout(land, 700);
}
function look(): void {
  const s = player!.spot();
  setSpot(s);
  if (s && replaying()) position = s.at;
}

/** After a programme, the next one: from the archive too, or live once it has caught up. */
async function goOn(): Promise<void> {
  const channel = current(), over = replaying();
  if (!channel || !over) return;
  look();
  savePosition();
  const next = await api.guide(over.end, over.end + 1).then((d) => d[channel.id]?.[0], () => undefined);
  if (current() !== channel || replaying() !== over) return;
  play(channel, next && (next.end <= Date.now() ? next.catchup : next.restart) ? next : null);
}

/** Tracks that have been chosen and are not there yet. */
export const [arriving, setArriving] = createSignal<{ audio: boolean; subtitles: boolean }>({ audio: false, subtitles: false });
const choices = { audio: 0, subtitles: 0 };
function awaitTrack(kind: keyof typeof choices, there: Promise<void>): void {
  const mine = ++choices[kind];
  setArriving({ ...arriving(), [kind]: true });
  const over = () => { if (mine === choices[kind]) setArriving({ ...arriving(), [kind]: false }); };
  there.then(over, over);
}
export function chooseAudio(track: Track): void { awaitTrack('audio', player!.chooseAudio(track.id, true)); }
export function chooseSubtitles(track: Track | null): void { awaitTrack('subtitles', player!.chooseSubtitles(track && track.id, true)); }
/** Goes over to the languages that the settings ask for, also when a programme brings them later. */
function followWishes(changed?: 'audio' | 'subtitles'): void {
  if (!player) return;
  const { audio, subtitles } = player.wished(changed);
  if (!running) return;
  if (audio) awaitTrack('audio', player.chooseAudio(audio.id, false));
  if (subtitles) awaitTrack('subtitles', player.chooseSubtitles(subtitles.id, false));
}
createRoot(() => {
  createEffect(on(audioWish, () => followWishes('audio'), { defer: true }));
  createEffect(on(subtitleWish, () => followWishes('subtitles'), { defer: true }));
});
export function sleepIn(minutes: number | null): void { batch(() => { setNow(Date.now()); setSleepAt(minutes === null ? null : Date.now() + minutes * MINUTE); }); }
/** The last minute, when any key keeps the TV on. */
export const sleepSoon = (): boolean => { const at = sleepAt(); return at !== null && at - now() <= MINUTE; };
/** Minutes left on the sleep timer. */
export const sleepLeft = (): number | null => { const at = sleepAt(); return at === null ? null : Math.max(1, Math.ceil((at - now()) / MINUTE)); };

function halt(): void {
  attempts++;
  savePosition();
  clearTimeout(retry);
  retry = 0;
  running = false;
  failing = true; // errors from the stream being closed are no news
  player!.stop();
}

/** Stops everything, as after logging out. */
export function quit(): void {
  halt();
  batch(() => { setCurrent(null); setPrevious(null); setReplaying(null); setPaused(false); setSpot(null); setPicture(null); setProblem(null); setLocked(null); });
}

/** `onChange` runs when a channel is chosen or starts; `onLogin` when Telekom asks to log in again. */
export async function startWatching(video: HTMLVideoElement, captions: HTMLElement, onChange: () => void, onLogin: () => void): Promise<void> {
  changed = onChange;
  loggedOut = onLogin;
  player = await createPlayer(video, captions, { failed: fail, ended: () => void goOn(), tracksChanged: () => {
    if (!player) return;
    setTracks(player.tracks());
    if (running) setPicture(player.size());
    followWishes();
  } });

  const watchdog = new Watchdog();
  setInterval(() => {
    const time = Date.now();
    if (sleepAt() !== null) {
      setNow(time);
      if (time >= sleepAt()!) { setSleepAt(null); log('sleep timer'); halt(); setCurrent(null); return window.close(); }
    }
    const state = watchdog.check(time, video.currentTime, running && !paused() && !document.hidden);
    if (state !== 'fine') {
      log(`picture ${state}: starting again`);
      setPicture(null);
      void attempt();
    } else if (running && !paused() && watchdog.still > STILL && !problem()) setProblem({ text: 'stalled', kind: 'network', retrying: true });
    else if (running && !watchdog.still && problem()) setProblem(null);
    // Full HD streams have an end some hours ahead.
    const until = player!.until();
    if (running && until && time > until - 5 * MINUTE) { log('stream window ends: opening again'); restart(); }
    if (running) {
      look();
      if (time - savedAt > SAVE_EVERY && !paused()) savePosition();
      // The next programme on a channel can be one for the lock.
      const programme = showing();
      if (programme && isLocked(current()!, programme)) lock(programme);
    } else if (locked() && current() && !isLocked(current()!, replaying() || airing(current()!.id, time))) void attempt();
    if (running && failures && time - started > SETTLED) failures = 0;
  }, 1000);
  window.addEventListener('online', () => { if (retry) void attempt(); });
  // In the background: free the stream slot; on return, start again.
  document.addEventListener('visibilitychange', () => {
    if (!current()) return;
    if (document.hidden) halt(); else { failures = 0; setPaused(false); setPicture(null); setProblem(null); void attempt(); }
  });
}
