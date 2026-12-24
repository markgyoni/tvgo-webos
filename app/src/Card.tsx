import { Show } from 'solid-js';
import type { Channel, Programme } from '../../shared/api';
import { dayName, t } from './i18n';
import { useLayer } from './nav';
import { clock, episode, hour } from './onair';
import { usePlot } from './plot';
import { reminded, toggleReminder } from './reminders';
import { follows, toggleSeries } from './followed';
import { leftAt, setMenu, watchLive } from './state';
import { play } from './watch';

/** All about one programme, and what can be done with it. */
export function Card(p: { channel: Channel; programme: Programme; close: () => void }) {
  let root!: HTMLDivElement;
  const plot = usePlot(() => p.channel.id, () => p.programme.start);
  const left = () => leftAt(p.channel.id, p.programme.start);
  const over = () => p.programme.end <= clock(), coming = () => p.programme.start > clock();
  const replay = (at: number | null) => { const { channel, programme } = p; setMenu(null); play(channel, programme, at); };
  useLayer(() => root, () => p.close());
  return <div class="card" ref={root} role="dialog">
    <h1>{p.programme.title}</h1>
    <p class="when">{p.channel.name} · {dayName(new Date(p.programme.start).setHours(0, 0, 0, 0))} {hour(p.programme.start)}–{hour(p.programme.end)}</p>
    <p class="when">{[episode(p.programme), ...(p.programme.genres || []), p.programme.rating].filter(Boolean).join(' · ')}</p>
    <p class="plot">{plot()}</p>
    <div class="choices">
      <Show when={over() && p.programme.catchup}>
        <Show when={left()}>{(at) => <button data-nav onClick={() => replay(at())}>{t('goOn')} ({Math.round((at() - p.programme.start) / 60000)} {t('minutes')})</button>}</Show>
        <button data-nav onClick={() => replay(null)}>{t(left() ? 'fromStart' : 'watch')}</button>
      </Show>
      <Show when={coming()}>
        <button data-nav onClick={() => toggleReminder(p.channel.id, p.programme)}>{t(reminded(p.channel.id, p.programme.start) ? 'reminderRemove' : 'reminderAdd')}</button>
      </Show>
      <button data-nav onClick={() => watchLive(p.channel)}>{t(over() || coming() ? 'watchChannel' : 'watch')}</button>
      <Show when={!over() && !coming() && p.programme.restart}><button data-nav onClick={() => replay(null)}>{t('fromStart')}</button></Show>
      <Show when={p.programme.series}><button data-nav onClick={() => toggleSeries(p.programme)}>{t(follows(p.programme.series) ? 'unfollow' : 'follow')}</button></Show>
      <button data-nav onClick={() => p.close()}>{t('close')}</button>
    </div>
  </div>;
}
