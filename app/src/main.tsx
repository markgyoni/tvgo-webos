import { createEffect, onMount, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { Login } from './Login';
import { Menu } from './Menu';
import { startNav } from './nav';
import { CheckPage } from './CheckPage';
import { Controls } from './Controls';
import { Dialogs } from './Dialogs';
import { Banner, Locked, Message, Notice, Paused, Radio, SleepSoon, Typed } from './Overlays';
import { language, subtitleSize, theme } from './settings';
import { begin, checking, controls, loggingIn, menu, onKey, onPictureClick, onUse } from './state';
import './style.css';

function App() {
  let video!: HTMLVideoElement;
  createEffect(() => { document.documentElement.dataset.theme = theme(); });
  createEffect(() => { document.documentElement.dataset.subtitles = subtitleSize(); });
  createEffect(() => { document.documentElement.lang = language(); });
  onMount(() => { startNav(onUse, onKey); void begin(video); });
  return <>
    <video ref={video} classList={{ corner: !!menu() }} onClick={onPictureClick} />
    <Radio />
    <Banner />
    <Show when={controls()}><Controls /></Show>
    <Show when={menu()}><Menu /></Show>
    <Show when={loggingIn()}><Login /></Show>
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
