// Search in the channels' names and in the guide.
import { createMemo, createSignal, onCleanup, onMount, Show } from 'solid-js';
import type { Channel, Programme } from '../../shared/api';
import { api, log } from './api';
import { Card } from './Card';
import { dayName, t, type Text } from './i18n';
import { focusItem, type Key, keyOf } from './nav';
import { clock, episode, hour } from './onair';
import { usePlot } from './plot';
import { reminded } from './reminders';
import { RowList } from './Rows';
import { allChannels, away, channels, findChannel, onUse, watchLive } from './state';
import { once } from './twins';

interface Hit { channel: Channel; programme: Programme | null }
const PAUSE = 900, SHORTEST = 2;

/** For comparing: without capitals and accents. */
export const plain = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Kept while the app is open, so that coming back shows the same.
const [text, setText] = createSignal('');
const [hits, setHits] = createSignal<Hit[]>([]);
const [note, setNote] = createSignal<Text | null>(null);
let asked = 0, last = '';

async function search(then?: () => void): Promise<void> {
  const wanted = text().trim();
  if (wanted === last && note() !== 'errorTelekom') return then?.();
  last = wanted;
  const mine = ++asked;
  if (wanted.length < SHORTEST) { setHits([]); return void setNote(null); }
  const named = channels().filter((c) => plain(c.name).indexOf(plain(wanted)) >= 0).map((channel): Hit => ({ channel, programme: null }));
  setHits(named);
  setNote('searching');
  try {
    const found = await api.search(wanted);
    if (mine !== asked) return;
    setHits(named.concat(once(found.filter((f) => !away(f.channel)), allChannels()).reduce<Hit[]>((list, f) => { const channel = findChannel(f.channel); return channel ? list.concat({ channel, programme: f.programme }) : list; }, [])));
    setNote(hits().length ? null : 'nothingFound');
    then?.();
  } catch (e) {
    if (mine !== asked) return;
    log('search: ' + (e as Error).message);
    setNote('errorTelekom');
  }
}

const field = () => document.querySelector<HTMLInputElement>('.field');
const rows = () => document.querySelectorAll<HTMLElement>('.found .row');
/** Up and down between the text and the results. True: handled here. */
export function searchKey(key: Key): boolean {
  const at = document.activeElement, box = field();
  if (!box || !at) return false;
  if (key === 'down' && at === box) { if (rows()[0]) focusItem(rows()[0]!); return true; }
  if (key === 'up' && at instanceof HTMLElement && at.matches('.found .row') && at.style.top === '0px') { focusItem(box); return true; }
  return false;
}

export function Search() {
  let input!: HTMLInputElement, timer = 0;
  const [pointed, setPointed] = createSignal<Hit | null>(null);
  const [open, setOpen] = createSignal<{ channel: Channel; programme: Programme } | null>(null);
  const chosen = createMemo(() => { const h = pointed(); return h && hits().indexOf(h) >= 0 ? h : hits()[0]; });
  const plot = usePlot(() => chosen()?.channel.id, () => chosen()?.programme?.start);
  const when = (h: Hit) => (h.programme ? `${h.channel.name} · ${dayName(new Date(h.programme.start).setHours(0, 0, 0, 0))} ${hour(h.programme.start)}` : '');
  const state = (p: Programme) => (p.end <= clock() ? t('watchable') : p.start <= clock() ? t('now') : '');

  // The field takes letters only after OK: focus alone would bring up the TV's keyboard in passing.
  const write = () => { input.blur(); input.readOnly = false; input.focus(); };
  const finish = () => { input.readOnly = true; clearTimeout(timer); };
  const toResults = () => { if (document.activeElement === input && rows()[0]) focusItem(rows()[0]!); };
  onMount(() => {
    input.addEventListener('keydown', (e) => {
      if (input.readOnly) return;
      const key = keyOf(e.keyCode);
      if (key === 'up' || key === 'down') { finish(); void search(); return; } // and moves on
      e.stopPropagation();
      if (onUse()) return e.preventDefault();
      if (key !== 'ok' && key !== 'back') return;
      e.preventDefault();
      write(); finish(); input.blur(); focusItem(input); // closes the TV's keyboard
      void search(key === 'ok' ? toResults : undefined);
    });
    const keyboard = (e: Event) => { if (!(e as CustomEvent<{ visibility?: boolean }>).detail?.visibility && !input.readOnly) { finish(); void search(); } };
    document.addEventListener('keyboardStateChange', keyboard);
    onCleanup(() => { document.removeEventListener('keyboardStateChange', keyboard); clearTimeout(timer); });
  });
  const press = (h: Hit) => { if (h.programme) setOpen({ channel: h.channel, programme: h.programme }); else watchLive(h.channel); };

  return <>
    <div class="found">
      <input class="field" data-nav ref={input} readOnly value={text()} placeholder={t('searchFor')} aria-label={t('search')} maxLength={60} onClick={() => { if (input.readOnly) write(); }} onBlur={finish}
        onInput={() => { setText(input.value); clearTimeout(timer); timer = window.setTimeout(() => void search(), PAUSE); }} />
      <Show when={note()}>{(n) => <p class="empty">{t(n())}</p>}</Show>
      <RowList items={hits()} height={112} class="list wide" first={0}>{(h, top) =>
        <button class="row" data-nav style={{ top: top() }} onFocus={() => setPointed(h)} onClick={() => press(h)}>
          <img src={h.channel.logo} alt="" />
          <span class="what">
            <span class="name">{h.programme ? h.programme.title : h.channel.name}</span>
            <Show when={h.programme}><span class="title">{when(h)}</span></Show>
          </span>
          <Show when={h.programme}>{(p) => <span class="when">{reminded(h.channel.id, p().start) ? t('reminder') : state(p())}</span>}</Show>
        </button>}
      </RowList>
    </div>
    <Show when={chosen()}>{(h) => <div class="about">
      <h2>{h().channel.name}</h2>
      <Show when={h().programme}>{(p) => <>
        <h1>{p().title}</h1>
        <p class="when">{when(h())}<Show when={episode(p())}> · {episode(p())}</Show></p>
        <p class="plot">{plot()}</p>
      </>}</Show>
    </div>}</Show>
    <Show when={open()}>{(o) => <div class="over"><Card channel={o().channel} programme={o().programme} close={() => setOpen(null)} /></div>}</Show>
  </>;
}
