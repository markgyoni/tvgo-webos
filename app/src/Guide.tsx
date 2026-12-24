// The programme guide: channels down, time across. The remote moves from programme to programme.
import { batch, createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import type { Channel, Programme } from '../../shared/api';
import { BLOCK, type Cell, DAY, isLoaded, need, row } from './blocks';
import { dayName, t } from './i18n';
import { focusItem, type Key, useLayer } from './nav';
import { airing, clock, episode, hour, loadOnAir } from './onair';
import { usePlot } from './plot';
import { channels, leftAt, setMenu } from './state';
import { current, play } from './watch';

const MINUTE = 60000, HALF = 30 * MINUTE;
const WIDTH = 1460, SPAN = BLOCK, PER_MINUTE = WIDTH / (SPAN / MINUTE);
const ROWS = 7, ROW = 90;
export const PAST = 7, AHEAD = 7; // days

const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

let keys: ((key: Key) => boolean) | null = null;
/** The remote's keys while a programme is in focus. True: handled here. */
export const guideKey = (key: Key): boolean => !!keys && keys(key);

export function Guide() {
  let root!: HTMLDivElement;
  const oldest = midnight(Date.now()) - PAST * DAY, newest = midnight(Date.now()) + (AHEAD + 1) * DAY;
  const nowLeft = () => Math.floor(Date.now() / HALF) * HALF - HALF;
  const here = Math.max(0, channels().findIndex((c) => c.id === current()?.id));
  const [left, setLeft] = createSignal(nowLeft());
  const [top, setTop] = createSignal(0);
  /** The programme in focus: the one on this row at this time. */
  const [line, setLine] = createSignal(here);
  const [time, setTime] = createSignal(Date.now());
  const [open, setOpen] = createSignal(false);
  let active = true; // the focus belongs in the grid

  const showLine = (n: number) => setTop(clamp(n - Math.floor(ROWS / 2), 0, Math.max(0, channels().length - ROWS)));
  showLine(here);
  const shown = createMemo(() => channels().slice(top(), top() + ROWS));
  const channel = () => channels()[line()];
  const cellAt = (id: string, at: number): Cell | undefined => row(id, at, at + 1)[0];
  const cell = createMemo(() => { const c = channel(); return c && cellAt(c.id, time()); });
  const programme = () => cell()?.programme || undefined;
  const plot = usePlot(() => channel()?.id, () => programme()?.start);

  // What is in view, and then what is likely next.
  createEffect(on([left, clock], ([from]) => {
    need(from, from + SPAN);
    const timer = setTimeout(() => { need(from - BLOCK, from); need(from + SPAN, from + SPAN + BLOCK); }, 600);
    onCleanup(() => clearTimeout(timer));
  }));

  const focusCell = () => {
    if (!active || open()) return;
    const c = channel(), at = cell();
    const item = c && at && root.querySelector<HTMLElement>(`[data-cell="${c.id}-${at.start}"]`);
    if (item && item !== document.activeElement) focusItem(item, false);
  };
  // After every change that may have drawn the programme in focus anew.
  createEffect(on([cell, top, left, open], focusCell));

  const across = (by: 1 | -1) => {
    const c = channel(), at = cell();
    if (!c || !at) return;
    const to = by > 0 ? at.end : at.start - 1;
    if (to < oldest || to >= newest) return;
    const next = cellAt(c.id, to)!, start = Math.max(next.start, oldest);
    batch(() => {
      setTime(start);
      if (start < left()) setLeft(Math.floor(start / HALF) * HALF);
      else if (start > left() + SPAN - 45 * MINUTE) setLeft(Math.floor(start / HALF) * HALF - HALF);
    });
  };
  const down = (by: number) => {
    const to = clamp(line() + by, 0, channels().length - 1);
    batch(() => {
      setLine(to);
      // A programme that began before the visible part stays where it is seen.
      setTime(clamp(time(), left(), left() + SPAN - MINUTE));
      if (to < top() + 1 || to > top() + ROWS - 2) showLine(to);
    });
  };
  const goTo = (at: number) => batch(() => { setTime(clamp(at, oldest, newest - 1)); setLeft(clamp(Math.floor(at / HALF) * HALF - HALF, oldest, newest - SPAN)); });
  const goNow = () => goTo(Date.now());
  const isNow = () => { const at = cell(); return !!at && at.start <= clock() && at.end > clock(); };
  const day = () => midnight(time());
  // The same hour on another day; not 24 hours on, because of summer time.
  const goDay = (by: number) => { const d = new Date(time()); d.setDate(d.getDate() + by); goTo(d.getTime()); };

  const watch = (c: Channel) => { setMenu(null); if (c.id !== current()?.id) play(c); };
  const press = () => { const c = channel(); if (!c) return; if (isNow()) watch(c); else if (programme()) setOpen(true); };

  onMount(() => {
    void loadOnAir();
    const track = (e: Event) => { active = !!(e.target as Element).closest('.cell'); };
    root.addEventListener('focusin', track);
    document.querySelector('.rail')?.addEventListener('focusin', track);
    keys = (key) => {
      if (open()) return false;
      if (!active && key === 'down' && document.activeElement?.closest('.days')) { active = true; focusCell(); return true; }
      if (!active) return false;
      if (key === 'up' && line() === 0) { focusItem(root.querySelector<HTMLElement>('.days button:nth-child(2)')!); return true; }
      if (key === 'up' || key === 'down') down(key === 'up' ? -1 : 1);
      else if (key === 'left' || key === 'right') across(key === 'left' ? -1 : 1);
      else if (key === 'channelUp' || key === 'channelDown') down(key === 'channelUp' ? -ROWS : ROWS);
      else if (key === 'back' && !isNow()) goNow();
      else return false;
      focusCell();
      return true;
    };
    focusCell();
    onCleanup(() => { keys = null; document.querySelector('.rail')?.removeEventListener('focusin', track); });
  });

  const x = (at: number) => (at - left()) / MINUTE * PER_MINUTE;
  const hours = createMemo(() => { const out: number[] = []; for (let h = left(); h < left() + SPAN; h += HALF) out.push(h); return out; });
  const nowInView = () => clock() > left() && clock() < left() + SPAN;

  return <div class="guide" ref={root}>
    <div class="days" data-group>
      <button data-nav disabled={day() <= oldest} onClick={() => goDay(-1)}>{t('dayBefore')}</button>
      <button data-nav onClick={goNow}>{t('now')}</button>
      <button data-nav disabled={day() >= newest - DAY} onClick={() => goDay(1)}>{t('dayAfter')}</button>
      <span class="day">{dayName(day())}</span>
    </div>
    <div class="details">
      <Show when={programme()} fallback={<p class="when">{channel()?.name}</p>}>{(p) => <>
        <h1>{p().title}</h1>
        <p class="when">{channel()?.name} · {hour(p().start)}–{hour(p().end)}<Show when={episode(p())}> · {episode(p())}</Show></p>
        <p class="plot">{plot()}</p>
      </>}</Show>
    </div>
    <div class="hours"><For each={hours()}>{(h) => <span style={{ left: `${x(h)}px` }}>{hour(h)}</span>}</For></div>
    <div class="grid" onWheel={(e) => setTop(clamp(top() + (e.deltaY > 0 ? 1 : -1), 0, Math.max(0, channels().length - ROWS)))}>
      <For each={shown()}>{(c, i) => <div class="gridrow" style={{ top: `${i() * ROW}px` }}>
        <span class="station" classList={{ on: c.id === current()?.id }}><span class="number">{c.number}</span><img src={c.logo} alt={c.name} /></span>
        <div class="cells">
          <For each={row(c.id, left(), left() + SPAN)}>{(at) => {
            const from = () => Math.max(0, x(at.start));
            return <button class="cell" data-nav data-cell={`${c.id}-${at.start}`} data-first={c.id === channel()?.id && at.start === cell()?.start ? '' : undefined}
              classList={{ now: at.start <= clock() && at.end > clock(), past: at.end <= clock() && !at.programme?.catchup, blank: !at.programme }}
              style={{ left: `${from()}px`, width: `${Math.min(WIDTH, x(at.end)) - from() - 4}px` }}
              onFocus={() => batch(() => { setLine(top() + i()); if (cell() !== at && cell()?.start !== at.start) setTime(Math.max(at.start, left())); })} onClick={press}>
              <Show when={at.programme} fallback={<span class="title">{isLoaded(at.start) ? t('noGuide') : t('loading')}</span>}>{(p) =>
                <><span class="title">{p().title}</span><span class="when">{hour(p().start)}</span></>}
              </Show>
            </button>;
          }}</For>
        </div>
      </div>}</For>
      <Show when={nowInView()}><div class="nowline" style={{ transform: `translateX(${x(clock())}px)` }} /></Show>
    </div>
    <Show when={open() && programme() && channel()}><Card channel={channel()!} programme={programme()!} plot={plot()} watch={watch} replay={(at) => { setMenu(null); play(channel()!, programme()!, at); }} close={() => { active = true; setOpen(false); }} /></Show>
  </div>;
}

/** All about one programme, and what can be done with it. */
function Card(p: { channel: Channel; programme: Programme; plot: string; watch: (c: Channel) => void; replay: (at: number | null) => void; close: () => void }) {
  let root!: HTMLDivElement;
  const left = () => leftAt(p.channel.id, p.programme.start);
  useLayer(() => root, p.close);
  return <div class="card" ref={root} role="dialog">
    <h1>{p.programme.title}</h1>
    <p class="when">{p.channel.name} · {dayName(midnight(p.programme.start))} {hour(p.programme.start)}–{hour(p.programme.end)}</p>
    <p class="when">{[episode(p.programme), ...(p.programme.genres || []), p.programme.rating].filter(Boolean).join(' · ')}</p>
    <p class="plot">{p.plot}</p>
    <div class="choices">
      <Show when={p.programme.end <= Date.now() && p.programme.catchup}>
        <Show when={left()}>{(at) => <button data-nav onClick={() => p.replay(at())}>{t('goOn')} ({Math.round((at() - p.programme.start) / MINUTE)} {t('minutes')})</button>}</Show>
        <button data-nav onClick={() => p.replay(null)}>{t(left() ? 'fromStart' : 'watch')}</button>
      </Show>
      <button data-nav onClick={() => p.watch(p.channel)}>{airing(p.channel.id)?.start === p.programme.start ? t('watch') : t('watchChannel')}</button>
      <button data-nav onClick={p.close}>{t('close')}</button>
    </div>
  </div>;
}
