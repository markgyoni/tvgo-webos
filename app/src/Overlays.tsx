// Shown over the picture: dark in both themes, so that they stay readable.
import { Show } from 'solid-js';
import { t } from './i18n';
import { banner, controls, menu, typed } from './state';
import { current, picture, problem, sleepSoon } from './watch';

export function ChannelLine() {
  return <Show when={current()}>{(c) =>
    <div class="line">
      <span class="number">{c().number}</span>
      <img src={c().logo} alt="" />
      <span class="name">{c().name}</span>
      <span class="picture">{picture() ?? (problem() ? '' : t('starting'))}</span>
    </div>}
  </Show>;
}

export function Banner() {
  return <Show when={!menu() && !controls() && banner() && current()}><div class="banner"><ChannelLine /></div></Show>;
}

export function Notice() {
  return <Show when={problem()}>{(p) =>
    <div class="notice" role="alert">
      {t(p().text)}<Show when={p().code}> ({p().code})</Show>
      <Show when={p().retrying}><p class="again">{t('retrying')}</p></Show>
    </div>}
  </Show>;
}

export function SleepSoon() {
  return <Show when={sleepSoon()}><div class="notice calm" role="alert">{t('sleepSoon')}</div></Show>;
}

export function Typed() {
  return <Show when={typed()}><div class="typed">{typed()}</div></Show>;
}
