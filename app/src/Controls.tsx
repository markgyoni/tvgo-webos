// The buttons over the picture: channels, previous channel, audio, subtitles, sleep timer.
import { For, Show, type JSX } from 'solid-js';
import { languageName, t, type Text } from './i18n';
import { useLayer } from './nav';
import { ChannelLine } from './Overlays';
import type { Track } from './player';
import { closeControls, openMenu, picker, playPrevious, setPicker, type Picker } from './state';
import { chooseAudio, chooseSubtitles, previous, sleepIn, sleepLeft, tracks } from './watch';

const SLEEP = [15, 30, 60, 90, 120];

function trackName(track: Track, among: Track[]): string {
  const twins = among.filter((x) => x.language === track.language && x.description === track.description);
  const more = [track.description ? t('audioDescription') : '', twins.length > 1 && track.channels > 2 ? '5.1' : ''].filter(Boolean).join(', ');
  // Still the same name twice: number them.
  const same = twins.filter((x) => x.channels > 2 === track.channels > 2);
  return languageName(track.language) + (more && ` (${more})`) + (same.length > 1 ? ` ${same.indexOf(track) + 1}` : '');
}
const activeName = (among: Track[]) => { const on = among.find((x) => x.active); return on ? trackName(on, among) : t('off'); };

export function Controls() {
  let root!: HTMLDivElement;
  useLayer(() => root, closeControls);
  const Button = (p: { name: Text; value?: JSX.Element; first?: boolean; press: () => void }) =>
    <button data-nav data-first={p.first ? '' : undefined} onClick={p.press}><span class="what">{t(p.name)}</span><Show when={p.value}><span class="value">{p.value}</span></Show></button>;
  return <>
    <div class="banner controls" ref={root}>
      <ChannelLine />
      <div class="buttons">
        <Button name="channels" first press={openMenu} />
        <Show when={previous()}>{(c) => <Button name="previous" value={c().name} press={playPrevious} />}</Show>
        <Show when={tracks().audio.length > 1}><Button name="audio" value={activeName(tracks().audio)} press={() => setPicker('audio')} /></Show>
        <Show when={tracks().subtitles.length}><Button name="subtitles" value={activeName(tracks().subtitles)} press={() => setPicker('subtitles')} /></Show>
        <Button name="sleep" value={sleepLeft() === null ? t('off') : `${sleepLeft()} ${t('minutes')}`} press={() => setPicker('sleep')} />
      </div>
    </div>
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
