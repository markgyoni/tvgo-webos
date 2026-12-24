// The followed series: what is on, comes soon, or can be watched of them.
import { createEffect, createMemo, createSignal, For, on, onCleanup, Show } from 'solid-js';
import type { Channel, Programme } from '../../shared/api';
import { api, log } from './api';
import { Card } from './Card';
import { dayName, t } from './i18n';
import { refocus } from './nav';
import { clock, episode, hour } from './onair';
import { usePlot } from './plot';
import { reminded } from './reminders';
import { RowList, type Rows } from './Rows';
import { episodes, followed, setEpisodes, unfollow } from './followed';
import { allChannels, away, findChannel } from './state';
import { once } from './twins';

interface Episode { channel: Channel; programme: Programme }

export function Series() {
  let rows: Rows | null = null;
  const [chosen, setChosen] = createSignal('');
  const [failed, setFailed] = createSignal(false);
  const [pointed, setPointed] = createSignal<Episode | null>(null);
  const [open, setOpen] = createSignal<Episode | null>(null);
  const known = () => (followed().some((s) => s.id === chosen()) ? chosen() : '');
  const ids = createMemo(() => followed().map((s) => s.id).join());
  createEffect(on(ids, (wanted) => {
    let gone = false;
    onCleanup(() => { gone = true; });
    setFailed(false);
    if (!wanted) return void setEpisodes([]);
    api.episodes(wanted.split(',')).then((found) => { if (!gone) setEpisodes(found); }, (e: Error) => { log('series: ' + e.message); if (!gone) setFailed(true); });
  }));
  const all = createMemo(() => once((episodes() || []).filter((f) => !away(f.channel)), allChannels())
    .reduce<Episode[]>((list, f) => { const channel = findChannel(f.channel); return channel ? list.concat({ channel, programme: f.programme }) : list; }, []));
  const shown = createMemo(() => all().filter((e) => (known() ? e.programme.series === known() : followed().some((s) => s.id === e.programme.series))));
  const at = createMemo(() => { const e = pointed(); return e && shown().indexOf(e) >= 0 ? e : shown()[0]; });
  const plot = usePlot(() => at()?.channel.id, () => at()?.programme.start);
  // Telekom's list of a series says neither season nor number; the guide does.
  const [told, setTold] = createSignal<Programme | null>(null);
  createEffect(on(at, (e) => {
    setTold(null);
    if (!e || episode(e.programme)) return;
    const { channel, programme } = e;
    const timer = setTimeout(() => {
      api.guide(programme.start, programme.start + 1).then((d) => { if (at() === e) setTold(d[channel.id]?.find((p) => p.start === programme.start) || null); }, () => undefined);
    }, 300);
    onCleanup(() => clearTimeout(timer));
  }));
  const which = (e: Episode) => episode(told() || e.programme);
  const when = (e: Episode) => `${e.channel.name} · ${dayName(new Date(e.programme.start).setHours(0, 0, 0, 0))} ${hour(e.programme.start)}`;
  const state = (p: Programme) => (p.end <= clock() ? t('watchable') : p.start <= clock() ? t('now') : '');
  createEffect(on(known, () => { rows?.show(0); setPointed(null); }, { defer: true }));
  // What had the focus may be gone.
  createEffect(() => { shown(); followed(); queueMicrotask(refocus); });

  return <>
    <Show when={followed().length} fallback={<div class="list wide"><p class="empty">{t('noSeries')}</p></div>}>
      <div class="categories" data-group data-scroll>
        <button data-nav data-home={known() ? undefined : ''} classList={{ on: !known() }} onClick={() => setChosen('')}>{t('all')}</button>
        <For each={followed()}>{(s) =>
          <button data-nav data-home={known() === s.id ? '' : undefined} classList={{ on: known() === s.id }} onClick={() => setChosen(s.id)}>{s.title}</button>}
        </For>
      </div>
      <Show when={shown().length} fallback={<div class="list"><p class="empty">{t(failed() ? 'errorTelekom' : episodes() && ids() === followed().map((s) => s.id).join() ? 'noEpisodes' : 'loading')}</p></div>}>
        <RowList items={shown()} height={112} class="list" first={0} ref={(r) => { rows = r; }}>{(e, top) =>
          <button class="row" data-nav data-first={e === shown()[0] ? '' : undefined} style={{ top: top() }} onFocus={() => setPointed(e)} onClick={() => setOpen(e)}>
            <img src={e.channel.logo} alt="" />
            <span class="what">
              <span class="name">{e.programme.title}</span>
              <span class="title">{when(e)}</span>
            </span>
            <span class="when">{reminded(e.channel.id, e.programme.start) ? t('reminder') : state(e.programme)}</span>
          </button>}
        </RowList>
      </Show>
    </Show>
    <Show when={known() || at()}><div class="about" data-group>
      <Show when={at()}>{(e) => <>
        <h2>{e().channel.name}</h2>
        <h1>{e().programme.title}</h1>
        <p class="when">{when(e())}</p>
        <Show when={which(e())}>{(x) => <p class="when">{x()}</p>}</Show>
        <p class="plot">{plot()}</p>
      </>}</Show>
      <div class="actions"><button data-nav onClick={() => unfollow(known() || at()!.programme.series!)}>{t('unfollow')}</button></div>
    </div></Show>
    <Show when={open()}>{(o) => <div class="over"><Card channel={o().channel} programme={o().programme} close={() => setOpen(null)} /></div>}</Show>
  </>;
}
