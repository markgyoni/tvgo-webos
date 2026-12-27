import { createEffect, onMount, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { startAds } from './ads';
import { Login } from './Login';
import { Transfer } from './Transfer';
import { Menu } from './Menu';
import { startNav } from './nav';
import { CheckPage } from './CheckPage';
import { Controls } from './Controls';
import { Dialogs } from './Dialogs';
import { Banner, Locked, Message, Notice, Paused, Radio, SkipAd, SleepSoon, Typed } from './Overlays';
import { hexOf, PRESETS, variables } from './colours';
import { accent, custom, language, subtitleSize, theme } from './settings';
import { begin, checking, controls, loggingIn, menu, onKey, onPictureClick, onUse, setMessage, transferring, watchForQuiet } from './state';
import './style.css';

function App() {
  let video!: HTMLVideoElement;
  createEffect(() => { document.documentElement.dataset.theme = theme(); });
  createEffect(() => {
    const kind = accent(), values = variables(kind === 'custom' ? hexOf(custom()) : PRESETS[kind], theme());
    Object.keys(values).forEach((name) => document.documentElement.style.setProperty(name, values[name]!));
  });
  createEffect(() => { document.documentElement.dataset.subtitles = subtitleSize(); });
  createEffect(() => { document.documentElement.lang = language(); });
  onMount(() => { startNav(onUse, onKey); startAds(() => setMessage('adsSkipped')); watchForQuiet(); void begin(video); });
  return <>
    <video ref={video} classList={{ corner: !!menu() }} onClick={onPictureClick} />
    <Radio />
    <Banner />
    <SkipAd />
    <Show when={controls()}><Controls /></Show>
    <Show when={menu()}><Menu /></Show>
    <Show when={loggingIn()}><Login /></Show>
    <Show when={transferring()}><Transfer /></Show>
    <Show when={checking()}><CheckPage /></Show>
    <Notice />
    <Locked />
    <Paused />
    <Message />
    <SleepSoon />
    <Typed />
    <Dialogs />
  </>;
}

render(() => <App />, document.getElementById('app')!);
