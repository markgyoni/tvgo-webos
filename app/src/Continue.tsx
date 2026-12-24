// Programmes watched in part, from the account: also those begun on another device.
import { createEffect, createSignal, onMount, Show } from 'solid-js';
import type { Position } from '../../shared/api';
import { dayName, t } from './i18n';
import { refocus } from './nav';
import { hour } from './onair';
import { usePlot } from './plot';
import { RowList } from './Rows';
import { channels, forgetPosition, goOnWith, loadPositions, positions } from './state';

export function Continue() {
  const [pointed, setPointed] = createSignal<string | null>(null);
  const chosen = () => positions().find((p) => p.id === pointed()) || positions()[0];
  const channel = (p: Position) => channels().find((c) => c.id === p.channel);
  const plot = usePlot(() => chosen()?.channel, () => chosen()?.start);
  const when = (p: Position) => `${channel(p)?.name} · ${dayName(new Date(p.start).setHours(0, 0, 0, 0))} ${hour(p.start)}`;
  onMount(loadPositions);
  // A removed row takes the focus with it.
  createEffect(() => { positions(); queueMicrotask(refocus); });
  return <>
    <Show when={positions().length} fallback={<div class="list wide"><p class="empty">{t('nothingToContinue')}</p></div>}>
      <RowList items={positions()} height={112} class="list wide" first={0}>{(p, top) =>
        <button class="row" data-nav data-first={p === positions()[0] ? '' : undefined} style={{ top: top() }} onFocus={() => setPointed(p.id)} onClick={() => goOnWith(p)}>
          <img src={channel(p)?.logo} alt="" />
          <span class="what">
            <span class="name">{p.title}</span>
            <span class="title">{when(p)}</span>
            <span class="bar"><span style={{ width: `${Math.min(100, p.seconds / p.runtime * 100).toFixed(1)}%` }} /></span>
          </span>
          <span class="when">{Math.max(0, Math.round((p.runtime - p.seconds) / 60))} {t('timeLeft')}</span>
        </button>}
      </RowList>
    </Show>
    <Show when={chosen()}>{(p) => <div class="about" data-group>
      <h2>{channel(p())?.name}</h2>
      <h1>{p().title}</h1>
      <p class="when">{when(p())}</p>
      <p class="plot">{plot()}</p>
      <div class="actions"><button data-nav onClick={() => forgetPosition(p())}>{t('remove')}</button></div>
    </div>}</Show>
  </>;
}
