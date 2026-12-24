// A long list of rows of one height. Only those in view and a few beside them exist, which keeps it fast on a TV.
import { createMemo, createSignal, For, type JSX, onMount } from 'solid-js';

const SCREEN = 1080, BESIDE = 6;

export interface Rows { show(index: number): void }

export function RowList<T extends object>(p: {
  items: T[]; height: number; class: string; first: number; children: (item: T, top: () => string) => JSX.Element; ref?: (rows: Rows) => void;
}) {
  let box!: HTMLDivElement;
  const [scrolled, setScrolled] = createSignal(0);
  const most = Math.ceil(SCREEN / p.height) + 2 * BESIDE;
  const from = createMemo(() => Math.max(0, Math.min(Math.floor(scrolled() / p.height) - BESIDE, p.items.length - most)));
  const shown = createMemo(() => p.items.slice(from(), from() + most));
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
      <For each={shown()}>{(item, i) => p.children(item, () => `${(from() + i()) * p.height}px`)}</For>
    </div>
  </div>;
}
