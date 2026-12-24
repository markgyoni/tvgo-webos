import { createEffect, createSignal, on, onCleanup } from 'solid-js';
import { api } from './api';

/** What a programme is about; asked for when the viewer stays on it. */
export function usePlot(channel: () => string | undefined, start: () => number | undefined): () => string {
  const [plot, setPlot] = createSignal('');
  createEffect(on(() => [channel(), start()] as const, ([id, at]) => {
    setPlot('');
    if (!id || !at) return;
    let gone = false;
    const timer = setTimeout(() => { api.plot(id, at).then((d) => { if (!gone) setPlot(d.plot); }, () => undefined); }, 300);
    onCleanup(() => { gone = true; clearTimeout(timer); });
  }));
  return plot;
}
