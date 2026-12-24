// The channel list: categories, the channels with what is on, and more about the one in focus.
import { createEffect, createMemo, createSignal, For, on as when, onCleanup, Show } from 'solid-js';
import type { Channel, Programme } from '../../shared/api';
import { t } from './i18n';
import { focusItem, type Key, refocus } from './nav';
import { usePlot } from './plot';
import { RowList, type Rows } from './Rows';
import { airing, episode, following, hour, progress } from './onair';
import { follows, toggleSeries } from './followed';
import { category, channels, hiddenChannels, hideChannel, moveChannel, setCategory, setFavourite, setMenu } from './state';
import { current, play, prepare } from './watch';

const FAVOURITES = '*favourites', RADIO = '*radio', ALL = '*all', HIDDEN = '*hidden';
export const STAR = 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z';

export function Bar(p: { of: Programme }) {
  return <span class="bar"><span style={{ width: `${(progress(p.of) * 100).toFixed(1)}%` }} /></span>;
}

const [moving, setMoving] = createSignal<string | null>(null);

/** The keys while a channel is being moved. True: handled here. */
export function movingKey(key: Key): boolean {
  if (!moving()) return false;
  if (key === 'up' || key === 'down') { shift(key === 'up' ? -1 : 1); return true; }
  if (key === 'ok') { drop(); return true; }
  if (key === 'back' || key === 'left') { cancel(); return true; }
  return true;
}
// Where the channel being moved is now, in a copy of the list.
const [draft, setDraft] = createSignal<Channel[] | null>(null);
let rows: Rows | null = null;
function focusRow(id: string): void {
  rows!.show((draft() || channels()).findIndex((c) => c.id === id));
  const row = document.querySelector<HTMLElement>(`.row[data-id="${id}"]`);
  if (row) focusItem(row);
}
function shift(by: number): void {
  const list = draft()!.slice(), from = list.findIndex((c) => c.id === moving()), to = from + by;
  if (to < 0 || to >= list.length) return;
  list.splice(to, 0, list.splice(from, 1)[0]!);
  setDraft(list);
  // Being put elsewhere in the page takes the focus away.
  focusRow(moving()!);
}
function begin(c: Channel): void {
  setCategory(ALL);
  setDraft(channels().slice());
  setMoving(c.id);
  focusRow(c.id);
}
function cancel(): void {
  const id = moving()!;
  setMoving(null);
  setDraft(null);
  focusRow(id);
}
function drop(): void {
  const list = draft()!, id = moving()!, at = list.findIndex((c) => c.id === id), before = list[at + 1];
  const same = channels().every((c, i) => c.id === list[i]!.id);
  if (!same) moveChannel(id, before ? before.id : null);
  cancel();
}

export function Channels() {
  const categories = createMemo(() => {
    const genres: string[] = [];
    channels().forEach((c) => { if (!c.radio) c.genres.forEach((g) => { if (genres.indexOf(g) < 0) genres.push(g); }); });
    return [{ id: ALL, name: () => t('all') }, { id: FAVOURITES, name: () => t('favourites') }, ...genres.map((g) => ({ id: g, name: () => g })),
      ...(channels().some((c) => c.radio) ? [{ id: RADIO, name: () => t('radio') }] : []),
      ...(hiddenChannels().length ? [{ id: HIDDEN, name: () => t('hidden') }] : [])];
  });
  const chosen = createMemo(() => (categories().some((x) => x.id === category()) ? category() : ALL));
  const shown = createMemo(() => {
    const of = chosen();
    if (of === HIDDEN) return hiddenChannels();
    return draft() || channels().filter((c) => of === ALL || (of === FAVOURITES ? c.favourite : of === RADIO ? c.radio : !c.radio && c.genres.indexOf(of) >= 0));
  });
  const [pointed, setPointed] = createSignal<string | null>(null);
  const first = createMemo(() => (shown().some((c) => c.id === current()?.id) ? current()!.id : shown()[0]?.id));
  const channel = () => shown().find((c) => c.id === (pointed() || first()));
  createEffect(when(chosen, () => { rows!.show(0); setPointed(null); }, { defer: true }));
  // Staying on a channel means that it may be next.
  createEffect(when(pointed, (id) => {
    const c = id && channels().find((x) => x.id === id);
    if (!c) return;
    const timer = setTimeout(() => prepare(c), 250);
    onCleanup(() => clearTimeout(timer));
  }));
  onCleanup(() => { setMoving(null); setDraft(null); });

  // The focus goes to the row beside, so that several can be hidden one after the other.
  const hide = (c: Channel, on: boolean) => {
    const list = shown(), at = list.findIndex((x) => x.id === c.id), next = list[at + 1] || list[at - 1];
    hideChannel(c.id, on);
    const to = next ? shown().findIndex((x) => x.id === next.id) : -1;
    if (to >= 0) rows!.show(to);
    const row = to >= 0 && document.querySelector<HTMLElement>(`.row[data-id="${next!.id}"]`);
    if (row) focusItem(row); else queueMicrotask(refocus);
  };
  const press = (c: Channel) => {
    if (moving()) return drop();
    setMenu(null);
    if (c.id !== current()?.id) play(c);
  };
  return <>
    <div class="categories" data-group data-tall data-scroll>
      <For each={categories()}>{(x) =>
        <button data-nav data-home={chosen() === x.id ? '' : undefined} classList={{ on: chosen() === x.id }} onClick={() => setCategory(x.id)}>{x.name()}</button>}
      </For>
    </div>
    <Show when={shown().length} fallback={<div class="list"><p class="empty">{t('noFavourites')}</p></div>}>
      <RowList items={shown()} height={112} class={moving() ? 'list moving' : 'list'} first={shown().findIndex((c) => c.id === first())} ref={(r) => { rows = r; }}>{(c, top) => {
        const now = createMemo(() => airing(c.id));
        return <button class="row" classList={{ on: c.id === current()?.id, moved: c.id === moving() }} data-id={c.id} data-nav data-first={c.id === first() ? '' : undefined}
          style={{ top: top() }} onFocus={() => setPointed(c.id)} onClick={() => press(c)}>
          <span class="number">{c.number}</span>
          <img src={c.logo} alt="" loading="lazy" />
          <span class="what">
            <span class="name">{c.name}<Show when={c.favourite}><svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d={STAR} /></svg></Show></span>
            <Show when={now()}>{(p) => <><span class="title">{p().title}</span><Bar of={p()} /></>}</Show>
          </span>
        </button>;
      }}</RowList>
    </Show>
    <Show when={channel()}>{(c) => <About channel={c()} hidden={chosen() === HIDDEN} hide={(on) => hide(c(), on)} move={() => begin(c())} />}</Show>
  </>;
}

function About(p: { channel: Channel; hidden: boolean; hide: (on: boolean) => void; move: () => void }) {
  const now = createMemo(() => airing(p.channel.id)), next = createMemo(() => following(p.channel.id));
  const plot = usePlot(() => p.channel.id, () => now()?.start);
  return <div class="about" data-group>
    <Show when={moving()} fallback={<>
      <h2>{p.channel.name}</h2>
      <Show when={now()}>{(x) => <>
        <h1>{x().title}</h1>
        <p class="when">{hour(x().start)}–{hour(x().end)}<Show when={episode(x())}> · {episode(x())}</Show></p>
        <Bar of={x()} />
        <p class="plot">{plot()}</p>
      </>}</Show>
      <Show when={next()}>{(x) => <p class="next">{hour(x().start)} {x().title}</p>}</Show>
      <div class="actions"><Show when={!p.hidden} fallback={<button data-nav onClick={() => p.hide(false)}>{t('unhide')}</button>}>
        <button data-nav aria-pressed={p.channel.favourite} onClick={() => setFavourite(p.channel, !p.channel.favourite)}>{t(p.channel.favourite ? 'favouriteRemove' : 'favouriteAdd')}</button>
        <Show when={now()?.series}><button data-nav aria-pressed={follows(now()!.series)} onClick={() => toggleSeries(now()!)}>{t(follows(now()!.series) ? 'unfollow' : 'follow')}</button></Show>
        <button data-nav onClick={p.move}>{t('move')}</button>
        <button data-nav onClick={() => p.hide(true)}>{t('hide')}</button>
      </Show></div>
    </>}>
      <h1>{p.channel.name}</h1>
      <p class="hint">{t('moveHint')}</p>
    </Show>
  </div>;
}
