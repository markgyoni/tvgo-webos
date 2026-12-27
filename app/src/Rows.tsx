// A long list of rows of one height. Only those in view and a few beside them exist, which keeps it fast on a TV.
import { createMemo, createSignal, For, type JSX, onCleanup, onMount } from 'solid-js';

const SCREEN = 1080, BESIDE = 6;

export interface Rows { show(index: number): void }

export function RowList<T extends object>(p: {
  items: T[]; height: number; class: string; first: number; children: (item: T, top: () => string) => JSX.Element; ref?: (rows: Rows) => void;
  /** Where an item is seen, when that is not its place in `items`. It stays there in the page, and whoever draws it shifts it. */
  place?: (item: T) => number;
  /** One that is there even out of view. */
  keep?: (item: T) => boolean;
}) {
  let box!: HTMLDivElement;
  const [scrolled, setScrolled] = createSignal(0);
  // The ones beside follow once the list is on screen, so that it opens faster.
  const [beside, setBeside] = createSignal(0);
  const later = setTimeout(() => setBeside(BESIDE), 150);
  onCleanup(() => clearTimeout(later));
  const most = () => Math.ceil(SCREEN / p.height) + 1 + 2 * beside();
  const from = createMemo(() => Math.max(0, Math.min(Math.floor(scrolled() / p.height) - beside(), p.items.length - most())));
  const shown = createMemo(() => (p.place ? p.items.filter((x) => { const at = p.place!(x); return (at >= from() && at < from() + most()) || p.keep?.(x); }) : p.items.slice(from(), from() + most())));
  const show = (index: number) => {
    const top = Math.max(0, (index + .5) * p.height - (box.clientHeight || SCREEN) / 2);
    setScrolled(top); // the rows are there at once, before the browser tells of the scrolling
    box.scrollTop = top;
  };
  if (p.first > 0) setScrolled((p.first + .5) * p.height - SCREEN / 2);
  onMount(() => { if (p.first > 0) show(p.first); });
  p.ref?.({ show });
  return <div class={p.class} data-group data-scroll ref={box} onScroll={() => setScrolled(box.scrollTop)}>
    <div class="rows" style={{ height: `${p.items.length * p.height}px` }}>
      <For each={shown()}>{(item, i) => p.children(item, () => `${(p.place ? p.items.indexOf(item) : from() + i()) * p.height}px`)}</For>
    </div>
  </div>;
}
