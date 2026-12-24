// Questions that wait for an answer: the PIN, a confirmation, a reminder.
import { createEffect, createSignal, For, on, onCleanup, Show } from 'solid-js';
import { api } from './api';
import { t, type Text } from './i18n';
import { type Key, useLayer } from './nav';
import { clock, hour } from './onair';
import { explain } from './player';
import { due, forget, type Reminder } from './reminders';
import { channels, loggingIn, pinAsked, question, setQuestion, watchLive } from './state';
import { behind, current } from './watch';

export function Dialogs() {
  const reminder = () => (!channels().length || loggingIn() || pinAsked() || question() ? undefined : due(clock()));
  // Already watching it: nothing to say.
  createEffect(on(reminder, (r) => { if (r && (r.channel === current()?.id && !behind() || !channels().some((c) => c.id === r.channel))) forget(r.channel, r.start); }));
  return <>
    <Show when={reminder()} keyed>{(r) => <Remind of={r} />}</Show>
    <Show when={question()} keyed>{(q) => <Confirm text={q.text} about={q.about} yes={q.yes} name={q.name} />}</Show>
    <Show when={pinAsked()} keyed>{(p) => <PinPad reason={p.reason} right={p.right} back={p.back} />}</Show>
  </>;
}

function PinPad(p: { reason: Text; right: () => void; back: () => void }) {
  let root!: HTMLDivElement;
  const [digits, setDigits] = createSignal('');
  const [trouble, setTrouble] = createSignal<Text | null>(null);
  let checking = false, gone = false;
  onCleanup(() => { gone = true; });
  const add = async (d: string) => {
    if (checking) return;
    setTrouble(null);
    setDigits(digits() + d);
    if (digits().length < 4) return;
    checking = true;
    try {
      const { right } = await api.checkPin(digits());
      if (gone) return;
      if (right) return p.right();
      setTrouble('wrongPin');
    } catch (e) { setTrouble(explain(e).text); }
    checking = false;
    setDigits('');
  };
  const typed = (key: Key) => { if (!/^\d$/.test(key)) return false; void add(key); return true; };
  useLayer(() => root, () => p.back(), typed);
  return <div class="dialog pin" ref={root} role="dialog">
    <h1>{t('pin')}</h1>
    <p>{t(trouble() || p.reason)}</p>
    <div class="dots"><For each={[0, 1, 2, 3]}>{(i) => <span classList={{ on: digits().length > i }} />}</For></div>
    <div class="pad">
      <For each={['1', '2', '3', '4', '5', '6', '7', '8', '9']}>{(d) => <button data-nav onClick={() => void add(d)}>{d}</button>}</For>
      <button data-nav class="word" onClick={() => p.back()}>{t('cancel')}</button>
      <button data-nav onClick={() => void add('0')}>0</button>
      <button data-nav class="word" onClick={() => { if (!checking) setDigits(digits().slice(0, -1)); }}>{t('erase')}</button>
    </div>
  </div>;
}

function Confirm(p: { text: Text; about?: string; name: Text; yes: () => void }) {
  let root!: HTMLDivElement;
  const close = () => setQuestion(null);
  useLayer(() => root, close);
  return <div class="dialog" ref={root} role="dialog">
    <Show when={p.about}><h1>{p.about}</h1></Show>
    <p>{t(p.text)}</p>
    <div class="choices">
      <button data-nav onClick={() => { close(); p.yes(); }}>{t(p.name)}</button>
      <button data-nav data-first onClick={close}>{t('cancel')}</button>
    </div>
  </div>;
}

function Remind(p: { of: Reminder }) {
  let root!: HTMLDivElement;
  const { channel: id, start, title } = p.of, shown = Date.now();
  const channel = () => channels().find((c) => c.id === id);
  const close = () => forget(id, start);
  const timer = setTimeout(close, 120000);
  onCleanup(() => clearTimeout(timer));
  // It comes unasked: a key that was meant for something else must not answer it.
  useLayer(() => root, close, () => Date.now() - shown < 1000);
  return <div class="dialog" ref={root} role="alertdialog">
    <h1>{title}</h1>
    <p>{channel()?.name} · {hour(start)}</p>
    <div class="choices">
      <button data-nav onClick={() => { const c = channel(); close(); if (c) watchLive(c); }}>{t('watch')}</button>
      <button data-nav onClick={close}>{t('close')}</button>
    </div>
  </div>;
}
