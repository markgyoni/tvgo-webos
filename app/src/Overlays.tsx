// Shown over the picture: dark in both themes, so that they stay readable.
import { Show } from 'solid-js';
import { adNow, skipAd } from './ads';
import { t } from './i18n';
import { Bar, NumberOf, Star } from './Channels';
import { following, hour } from './onair';
import { banner, controls, menu, message, numberOf, pinAsked, typed, typedOwn } from './state';
import { arriving, current, locked, paused, picture, problem, replaying, showing, sleepSoon, spot } from './watch';

export function ChannelLine() {
  const now = showing, next = () => (replaying() ? undefined : following(current()!.id, spot()?.at));
  return <Show when={current()}>{(c) => <>
    <div class="line">
      <NumberOf {...numberOf(c())} />
      <img src={c().logo} alt="" />
      <span class="name">{c().name}</span>
      <span class="picture">{picture() ?? (problem() ? '' : t('starting'))}</span>
    </div>
    <Show when={now()}>{(p) => <div class="onair">
      <span class="title">{p().title}</span><span class="when">{hour(p().start)}–{hour(p().end)}</span>
      <Show when={next()}>{(n) => <span class="next">{hour(n().start)} {n().title}</span>}</Show>
      <Bar of={p()} />
    </div>}</Show>
  </>}</Show>;
}

/** For radio that sends no picture of its own; Telekom's do. */
export function Radio() {
  return <Show when={current()?.radio && picture() === '' && !menu() && !problem() && current()}>{(c) =>
    <div class="radio"><img src={c().logo} alt="" /><p>{c().name}</p></div>}
  </Show>;
}

export function Message() {
  return <Show when={message()}>{(m) => <div class="notice calm" role="alert">{t(m())}</div>}</Show>;
}

export function Banner() {
  return <Show when={!menu() && !controls() && banner() && current()}><div class="banner"><ChannelLine /></div></Show>;
}

/** During advertising in what is watched afterwards. */
export function SkipAd() {
  return <Show when={adNow() && !menu() && !controls() && !banner() && !paused() && !problem()}>
    <button class="skip" tabIndex={-1} onClick={skipAd}>{t('skipAds')}<span>{t('ok')}</span></button>
  </Show>;
}

export function Notice() {
  return <Show when={problem()}>{(p) =>
    <div class="notice" role="alert">
      {t(p().text)}<Show when={p().code}> ({p().code})</Show>
      <Show when={p().retrying}><p class="again">{t('retrying')}</p></Show>
    </div>}
  </Show>;
}

export function Locked() {
  return <Show when={locked() && !pinAsked() && !menu()}><div class="notice calm">{t('lockedHint')}</div></Show>;
}

export function Paused() {
  return <Show when={paused() && !controls() && !menu()}><div class="notice calm">{t('paused')}</div></Show>;
}

/** The old sound goes on until the new one is there. */
export function Arriving() {
  return <Show when={!menu() && (arriving().audio || arriving().subtitles)}>
    <div class="arriving" role="status"><span class="spinner" />{t(arriving().audio ? 'audioLoading' : 'subtitlesLoading')}</div>
  </Show>;
}

export function SleepSoon() {
  return <Show when={sleepSoon()}><div class="notice calm" role="alert">{t('sleepSoon')}</div></Show>;
}

export function Typed() {
  return <Show when={typed()}><div class="typed"><Show when={typedOwn()}><Star /></Show>{typed()}</div></Show>;
}
