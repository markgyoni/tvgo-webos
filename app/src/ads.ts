// Advertising breaks in recordings: programmes that are over. The service finds them while one plays; this skips them. Live TV is left alone.
import { createEffect, createMemo, createRoot, createSignal, on, onCleanup } from 'solid-js';
import type { Break } from '../../shared/api';
import { api, log } from './api';
import { breakAt } from './breakAt';
import { clock } from './onair';
import { ads } from './settings';
import { current, paused, picture, replaying, seek, showing, spot, target } from './watch';

const FIRST = 3000, AGAIN = 10000;

const [breaks, setBreaks] = createSignal<Break[]>([]);
export { breaks };

/** The break in the picture. */
export const adNow = createRoot(() => createMemo(() => { const s = spot(); return s && target() === null && breaks().length ? breakAt(s.at, breaks()) : undefined; }));

// Going back into one of these is on purpose.
let skipped: Break[] = [];
export function skipAd(): void {
  const b = adNow(), s = spot();
  if (!b || !s) return;
  skipped.push(b);
  seek(Math.min(b.to, s.to - 1000));
}

/** `onSkip` runs when a break was skipped by itself. */
export function startAds(onSkip: () => void): void {
  createRoot(() => {
    const watched = createMemo(() => { const p = replaying(); return ads() !== 'off' && picture() && p && p.end <= clock() && showing() === p ? `${current()!.id}|${p.start}|${p.end}` : ''; });
    createEffect(on(watched, (key) => {
      setBreaks([]);
      skipped = [];
      if (!key) return;
      const [channel, start, end] = key.split('|') as [string, string, string];
      let timer = 0, gone = false;
      const ask = () => {
        api.breaks(channel, Number(start), Number(end), spot()?.at || Number(start)).then((d) => {
          if (gone) return;
          setBreaks(d.breaks);
          if (d.done) log(`breaks: ${d.breaks.length}`); else timer = window.setTimeout(ask, AGAIN);
        }, (e: Error) => { log('breaks: ' + e.message); if (!gone) timer = window.setTimeout(ask, 3 * AGAIN); });
      };
      timer = window.setTimeout(ask, FIRST);
      onCleanup(() => { gone = true; clearTimeout(timer); });
    }));
    createEffect(on(adNow, (b) => {
      if (!b || ads() !== 'auto' || paused() || breakAt(spot()!.at, skipped)) return;
      skipAd();
      onSkip();
    }));
  });
}
