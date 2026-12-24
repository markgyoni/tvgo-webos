// Shown over the picture: dark in both themes, so that they stay readable.
import { Show } from 'solid-js';
import { t } from './i18n';
import { banner, current, menu, picture, problem, typed } from './state';

export function Banner() {
  return <Show when={!menu() && banner() && current()}>{(c) =>
    <div class="banner">
      <span class="number">{c().number}</span>
      <img src={c().logo} alt="" />
      <span class="name">{c().name}</span>
      <span class="picture">{picture() ?? t('starting')}</span>
    </div>}
  </Show>;
}

export function Notice() {
  return <Show when={problem()}>{(p) =>
    <div class="notice" role="alert">{t(p().text)}<Show when={p().code}> ({p().code})</Show></div>}
  </Show>;
}

export function Typed() {
  return <Show when={typed()}><div class="typed">{typed()}</div></Show>;
}
