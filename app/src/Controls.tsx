// The buttons over the picture: channels, previous channel, audio, subtitles, sleep timer.
import { For, Show, type JSX } from 'solid-js';
import { adNow, breaks, skipAd } from './ads';
import { clock } from './onair';
import { languageName, t, type Text } from './i18n';
import { focusItem, type Key, useLayer } from './nav';
import { ChannelLine } from './Overlays';
import type { Track } from './player';
import { closeControls, openMenu, picker, playPrevious, setPicker, type Picker } from './state';
import { behind, chooseAudio, chooseSubtitles, current, hold, paused, play, previous, replaying, seek, showing, sleepIn, sleepLeft, spot, target, tracks, wind } from './watch';

const SLEEP = [15, 30, 60, 90, 120];

function trackName(track: Track, among: Track[]): string {
  const twins = among.filter((x) => languageName(x.language) === languageName(track.language) && x.description === track.description);
  const more = [track.description ? t('audioDescription') : '', twins.length > 1 && track.channels > 2 ? '5.1' : ''].filter(Boolean).join(', ');
  // Still the same name twice: number them.
  const same = twins.filter((x) => x.channels > 2 === track.channels > 2);
  return languageName(track.language) + (more && ` (${more})`) + (same.length > 1 ? ` ${same.indexOf(track) + 1}` : '');
}
const activeName = (among: Track[]) => { const on = among.find((x) => x.active); return on ? trackName(on, among) : t('off'); };

/** Left and right wind while the time bar is in focus. It is as wide as all buttons: down goes to the first one. */
function windKey(key: Key): boolean {
  if (!document.activeElement?.classList.contains('seek')) return false;
  if (key === 'down') { focusItem(document.querySelector<HTMLElement>('.controls .buttons button')!); return true; }
  if (key !== 'left' && key !== 'right') return false;
  wind(key === 'left' ? -1 : 1);
  return true;
}
function length(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)), two = (n: number) => (n < 10 ? '0' : '') + n, h = Math.floor(s / 3600);
  return (h ? h + ':' + two(Math.floor(s / 60) % 60) : String(Math.floor(s / 60))) + ':' + two(s % 60);
}

/** The programme in the picture: how far it is, and what of it can be played. */
function TimeBar() {
  const range = () => { const p = showing(), s = spot()!; return p ? { from: p.start, to: p.end } : { from: s.from, to: s.to }; };
  const at = () => target() ?? spot()!.at;
  const part = (time: number) => `${(Math.max(0, Math.min(1, (time - range().from) / (range().to - range().from))) * 100).toFixed(2)}%`;
  return <Show when={spot()}>{(s) =>
    <button class="seek" data-nav data-first={target() === null ? undefined : ''} onClick={(e) => {
      if (!e.detail) return hold(!paused()); // OK on the remote, not a click
      const line = e.currentTarget.querySelector('.line')!.getBoundingClientRect();
      seek(range().from + (e.clientX - line.left) / line.width * (range().to - range().from));
    }}>
      <span class="time">{length(at() - range().from)}</span>
      <span class="line"><span class="playable" style={{ left: part(s().from), right: `calc(100% - ${part(Math.min(s().to, clock()))})` }} /><For each={breaks()}>{(b) => <span class="ad" style={{ left: part(b.from), right: `calc(100% - ${part(b.to)})` }} />}</For><span class="done" style={{ width: part(at()) }} /><span class="knob" style={{ left: part(at()) }} /></span>
      <span class="time">{length(range().to - range().from)}</span>
    </button>}
  </Show>;
}

/** Plays the programme in the picture from its beginning. */
function fromStart(): void {
  const p = showing(), s = spot();
  if (!p) return;
  if (replaying() || (s && s.from <= p.start)) seek(p.start); else play(current()!, p);
}

/** What is on, with everything that can be done. */
export function Card(p: { ref?: (e: HTMLDivElement) => void }) {
  const Button = (p: { name: Text; value?: JSX.Element; press: () => void }) =>
    <button data-nav onClick={p.press}><span class="what">{t(p.name)}</span><Show when={p.value}><span class="value">{p.value}</span></Show></button>;
  return <div class="banner controls" ref={p.ref}>
    <ChannelLine />
    <TimeBar />
    <div class="buttons">
      <button class="icon" data-nav data-first="" aria-label={t(paused() ? 'resume' : 'pause')} onClick={() => hold(!paused())}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paused() ? 'M7 4.5v15l12.5-7.5z' : 'M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z'} /></svg>
      </button>
      <Show when={adNow()}><Button name="skipAds" press={skipAd} /></Show>
      <Show when={showing() && (replaying() || showing()!.restart)}><Button name="fromStart" press={fromStart} /></Show>
      <Show when={behind()}><Button name="live" press={() => play(current()!)} /></Show>
      <Button name="channels" press={openMenu} />
      <Show when={previous()}>{(c) => <Button name="previous" value={c().name} press={playPrevious} />}</Show>
      <Show when={tracks().audio.length > 1}><Button name="audio" value={activeName(tracks().audio)} press={() => setPicker('audio')} /></Show>
      <Show when={tracks().subtitles.length}><Button name="subtitles" value={activeName(tracks().subtitles)} press={() => setPicker('subtitles')} /></Show>
      <Button name="sleep" value={sleepLeft() === null ? t('off') : `${sleepLeft()} ${t('minutes')}`} press={() => setPicker('sleep')} />
    </div>
  </div>;
}

export function Controls() {
  let root!: HTMLDivElement;
  useLayer(() => root, closeControls, windKey);
  return <>
    <Card ref={(e) => { root = e; }} />
    <Show when={picker()} keyed>{(p) => <Choices of={p} />}</Show>
  </>;
}

interface Option { name: string; on: boolean; choose: () => void }

function Choices(p: { of: Picker }) {
  let root!: HTMLDivElement;
  useLayer(() => root, () => setPicker(null));
  const options = (): Option[] => {
    const { audio, subtitles } = tracks();
    if (p.of === 'audio') return audio.map((x) => ({ name: trackName(x, audio), on: x.active, choose: () => chooseAudio(x) }));
    if (p.of === 'subtitles') {
      return [{ name: t('off'), on: !subtitles.some((x) => x.active), choose: () => chooseSubtitles(null) },
        ...subtitles.map((x) => ({ name: trackName(x, subtitles), on: x.active, choose: () => chooseSubtitles(x) }))];
    }
    return [{ name: t('off'), on: sleepLeft() === null, choose: () => sleepIn(null) },
      ...SLEEP.map((m) => ({ name: `${m} ${t('minutes')}`, on: false, choose: () => sleepIn(m) }))];
  };
  return <div class="choicelist" ref={root} role="radiogroup" aria-label={t(p.of)}>
    <h2>{t(p.of)}</h2>
    <div data-scroll class="scroll">
      <For each={options()}>{(o) =>
        <button data-nav data-first={o.on ? '' : undefined} role="radio" aria-checked={o.on} classList={{ on: o.on }} onClick={() => { o.choose(); setPicker(null); }}>{o.name}</button>}
      </For>
    </div>
  </div>;
}
