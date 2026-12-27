// The channel list: categories, the channels with what is on, and more about the one in focus.
import { createEffect, createMemo, createSignal, For, on as when, onCleanup, Show } from 'solid-js';
import type { Channel, Programme } from '../../shared/api';
import { t } from './i18n';
import { isHeld, landing, lift, listed, moving, placeOf, press, ROW, shiftOf, startDragging, useRows } from './moving';
import { focusItem, refocus } from './nav';
import { usePlot } from './plot';
import { RowList, type Rows } from './Rows';
import { airing, episode, following, hour, progress } from './onair';
import { follows, toggleSeries } from './followed';
import { ALL, FAVOURITES, HIDDEN, RADIO } from './lineup';
import { category, channels, channelsOf, choose, hiddenChannels, hideChannel, setCategory, setFavourite } from './state';
import { current, prepare } from './watch';

export const STAR = 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z';

export const Star = () => <svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d={STAR} /></svg>;
/** A channel's number; with a star when it is the viewer's own, not Telekom's. */
export function NumberOf(p: { number: number; own: boolean }) {
  return <span class="number" classList={{ own: p.own }}><Show when={p.own}><Star /></Show>{p.number}</span>;
}

export function Bar(p: { of: Programme }) {
  return <span class="bar"><span style={{ width: `${(progress(p.of) * 100).toFixed(1)}%` }} /></span>;
}

let rows: Rows | null = null;

export function Channels() {
  const categories = createMemo(() => {
    const genres: string[] = [];
    channels().forEach((c) => { if (!c.radio) c.genres.forEach((g) => { if (genres.indexOf(g) < 0) genres.push(g); }); });
    return [{ id: ALL, name: () => t('all') }, { id: FAVOURITES, name: () => t('favourites') }, ...genres.map((g) => ({ id: g, name: () => g })),
      ...(channels().some((c) => c.radio) ? [{ id: RADIO, name: () => t('radio') }] : []),
      ...(hiddenChannels().length ? [{ id: HIDDEN, name: () => t('hidden') }] : [])];
  });
  const chosen = createMemo(() => (categories().some((x) => x.id === category()) ? category() : ALL));
  const shown = createMemo(() => listed() || channelsOf(chosen()));
  const own = () => chosen() === FAVOURITES;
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
  onCleanup(startDragging());

  // The focus goes to the row beside, so that several can be hidden one after the other.
  const hide = (c: Channel, on: boolean) => {
    const list = shown(), at = list.findIndex((x) => x.id === c.id), next = list[at + 1] || list[at - 1];
    hideChannel(c.id, on);
    const to = next ? shown().findIndex((x) => x.id === next.id) : -1;
    if (to >= 0) rows!.show(to);
    const row = to >= 0 && document.querySelector<HTMLElement>(`.row[data-id="${next!.id}"]`);
    if (row) focusItem(row); else queueMicrotask(refocus);
  };
  const movable = () => own() && shown().length > 1;
  return <>
    <div class="categories" data-group data-tall data-scroll>
      <For each={categories()}>{(x) =>
        <button data-nav data-home={chosen() === x.id ? '' : undefined} classList={{ on: chosen() === x.id }} onClick={() => setCategory(x.id)}>{x.name()}</button>}
      </For>
    </div>
    <Show when={shown().length} fallback={<div class="list"><p class="empty">{t('noFavourites')}</p></div>}>
      <RowList items={shown()} height={ROW} class={moving() ? 'list moving' : 'list'} place={moving() ? (c) => placeOf(c.id) : undefined} keep={(c) => c.id === moving()} first={shown().findIndex((c) => c.id === first())} ref={(r) => { rows = r; useRows(r); }}>{(c, top) => {
        const now = createMemo(() => airing(c.id));
        const up = () => c.id === moving();
        return <button class="row" classList={{ on: c.id === current()?.id, moved: up(), up: up() && !landing(), held: isHeld(c.id) }} data-id={c.id} data-nav data-first={c.id === first() ? '' : undefined}
          style={{ top: top(), transform: shiftOf(c.id) }} onFocus={() => setPointed(c.id)} onMouseDown={(e) => { if (movable()) press(e, c, !!(e.target as Element).closest('.handle')); }}
          onClick={(e) => { if ((e.target as Element).closest('.handle')) lift(c, true); else choose(c, chosen()); }}>
          <NumberOf number={own() ? (moving() ? placeOf(c.id) : shown().findIndex((x) => x.id === c.id)) + 1 : c.number} own={own()} />
          <img src={c.logo} alt="" loading="lazy" />
          <span class="what">
            <span class="name">{c.name}<Show when={c.favourite && !own()}><Star /></Show></span>
            <Show when={now()}>{(p) => <><span class="title">{p().title}</span><Bar of={p()} /></>}</Show>
          </span>
          {/* Only for the pointer: with the keys there is the button beside. */}
          <Show when={movable()}><span class="handle"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v.01M15 5v.01M9 12v.01M15 12v.01M9 19v.01M15 19v.01" /></svg></span></Show>
        </button>;
      }}</RowList>
    </Show>
    <Show when={channel()}>{(c) => <About channel={c()} hidden={chosen() === HIDDEN} movable={movable()} hide={(on) => hide(c(), on)} move={(withPointer) => lift(c(), withPointer)} />}</Show>
  </>;
}

function About(p: { channel: Channel; hidden: boolean; movable: boolean; hide: (on: boolean) => void; move: (withPointer: boolean) => void }) {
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
        <Show when={p.movable}><button data-nav onClick={(e) => p.move(e.detail > 0)}>{t('move')}</button></Show>
        <button data-nav onClick={() => p.hide(true)}>{t('hide')}</button>
      </Show></div>
    </>}>
      <h1>{p.channel.name}</h1>
      <p class="hint">{t('moveHint')}</p>
    </Show>
  </div>;
}
