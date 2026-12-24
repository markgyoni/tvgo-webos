import { createEffect, onMount, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { Login } from './Login';
import { Menu } from './Menu';
import { startNav } from './nav';
import { Banner, Notice, Typed } from './Overlays';
import { language, theme } from './settings';
import { begin, loggingIn, menu, onKey } from './state';
import './style.css';

function App() {
  let video!: HTMLVideoElement;
  createEffect(() => { document.documentElement.dataset.theme = theme(); });
  createEffect(() => { document.documentElement.lang = language(); });
  onMount(() => { startNav(onKey); void begin(video); });
  return <>
    <video ref={video} />
    <Banner />
    <Show when={menu()}><Menu /></Show>
    <Show when={loggingIn()}><Login /></Show>
    <Notice />
    <Typed />
  </>;
}

render(() => <App />, document.getElementById('app')!);
