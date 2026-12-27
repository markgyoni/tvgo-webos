// Moving around with the remote: arrow keys go to the nearest item, and the pointer focuses what it is over.
// Items are elements with data-nav. Optional attributes:
//   data-first   focused when its layer opens
//   data-group   on a container: up and down stay inside it, and coming back returns to the item last used there
//   data-top     on a group: coming in for the first time goes to its first item, not to the nearest
//   data-home    in a group: coming back goes here instead
//   data-tall    on a group: left and right reach it from any height, also from below its last item
//   data-scroll  on a container: scrolls to keep the focused item in view
import { onCleanup, onMount } from 'solid-js';

export type Direction = 'up' | 'down' | 'left' | 'right';
export type Key = Direction | 'ok' | 'back' | 'channelUp' | 'channelDown' | 'play' | 'pause' | 'playPause' | 'stop' | 'rewind' | 'forward' | `${number}`;
export interface Box { left: number; top: number; right: number; bottom: number }

const KEYS: Record<number, Key> = {
  13: 'ok', 27: 'back', 461: 'back', 33: 'channelUp', 34: 'channelDown', 37: 'left', 38: 'up', 39: 'right', 40: 'down',
  415: 'play', 19: 'pause', 10252: 'playPause', 413: 'stop', 412: 'rewind', 417: 'forward',
};
export function keyOf(code: number): Key | null {
  if (code >= 48 && code <= 57) return `${code - 48}`;
  if (code >= 96 && code <= 105) return `${code - 96}`; // a keyboard's number pad
  return KEYS[code] || null;
}

/** Index of the box nearest to `from` in a direction, or -1. Boxes straight ahead win over those to the side. */
export function nearest(from: Box, boxes: Box[], direction: Direction): number {
  const vertical = direction === 'up' || direction === 'down', forward = direction === 'down' || direction === 'right';
  const [start, end, sideStart, sideEnd] = vertical ? ['top', 'bottom', 'left', 'right'] as const : ['left', 'right', 'top', 'bottom'] as const;
  let best = -1, bestScore = Infinity;
  boxes.forEach((b, i) => {
    const ahead = forward ? b[start] - from[end] : from[start] - b[end];
    if (ahead < -1) return; // one pixel of rounding is fine
    const aside = Math.max(0, b[sideStart] - from[sideEnd], from[sideStart] - b[sideEnd]);
    const offCentre = Math.abs(b[sideStart] + b[sideEnd] - from[sideStart] - from[sideEnd]) / 2;
    const score = Math.max(0, ahead) + aside * 3 + offCentre / 100;
    if (score < bestScore) { best = i; bestScore = score; }
  });
  return best;
}

interface Layer { root: HTMLElement; back: () => void; last: HTMLElement | null; keys: (key: Key) => boolean }
const layers: Layer[] = [];
const lastInGroup = new WeakMap<Element, HTMLElement>();
const top = (): Layer | undefined => layers[layers.length - 1];
const itemsOf = (l: Layer) => Array.from(l.root.querySelectorAll<HTMLElement>('[data-nav]:not([disabled])')).filter((e) => e.offsetParent !== null);

function reveal(item: HTMLElement): void {
  const box = item.closest<HTMLElement>('[data-scroll]');
  if (!box) return;
  const b = box.getBoundingClientRect(), i = item.getBoundingClientRect();
  // In the middle where possible, so that what comes next is visible.
  box.scrollTop += i.top + i.height / 2 - (b.top + b.height / 2);
}
export function focusItem(item: HTMLElement, scroll = true): void {
  const layer = top();
  if (layer) layer.last = item;
  const group = item.closest('[data-group]');
  if (group) lastInGroup.set(group, item);
  item.focus({ preventScroll: true });
  if (scroll) reveal(item);
}
function focusFirst(layer: Layer): void {
  const item = layer.root.querySelector<HTMLElement>('[data-first]') || itemsOf(layer)[0];
  if (item) focusItem(item);
}
function focused(layer: Layer): HTMLElement | null {
  const a = document.activeElement;
  return a instanceof HTMLElement && a.hasAttribute('data-nav') && layer.root.contains(a) ? a : null;
}

/** For when what was in focus is gone from the page. */
export function refocus(): void { const layer = top(); if (layer && !focused(layer)) focusFirst(layer); }

function move(layer: Layer, direction: Direction): void {
  const from = focused(layer);
  if (!from) return focusFirst(layer);
  const own = from.closest('[data-group]'), vertical = direction === 'up' || direction === 'down';
  const items = itemsOf(layer).filter((e) => e !== from && (!vertical || e.closest('[data-group]') === own));
  const boxOf = (e: HTMLElement): Box => {
    const box = e.getBoundingClientRect(), tall = !vertical && e.closest('[data-tall]')?.getBoundingClientRect();
    return tall ? { left: box.left, right: box.right, top: tall.top, bottom: tall.bottom } : box;
  };
  const next = items[nearest(from.getBoundingClientRect(), items.map(boxOf), direction)];
  if (!next) return;
  const group = next.closest('[data-group]');
  if (!group || group === own) return focusItem(next);
  const last = group.querySelector<HTMLElement>('[data-home]') || lastInGroup.get(group);
  const first = group.hasAttribute('data-top') ? group.querySelector<HTMLElement>('[data-nav]') : null;
  focusItem(last && group.contains(last) ? last : first || next);
}

/** Makes an element the place that the remote controls, until it goes away. `keys` sees each key first; true: it is done with. */
export function useLayer(root: () => HTMLElement, back: () => void, keys: (key: Key) => boolean = () => false): void {
  const layer: Layer = { root: null as unknown as HTMLElement, back, last: null, keys };
  onMount(() => { layer.root = root(); layers.push(layer); focusFirst(layer); });
  onCleanup(() => {
    layers.splice(layers.indexOf(layer), 1);
    const below = top();
    if (below && below.last && below.root.contains(below.last)) focusItem(below.last);
  });
}

let pinned = false;
/** Keeps the focus where it is, whatever the pointer passes over. */
export function pin(on: boolean): void { pinned = on; }

/** Listens to the remote. `first` sees every use and can keep it to itself; `other` gets the keys that no open layer uses. */
export function startNav(first: () => boolean, other: (key: Key, layered: boolean) => void): void {
  document.addEventListener('keydown', (e) => {
    const key = keyOf(e.keyCode), layer = top();
    if (!key) return;
    e.preventDefault();
    if (first()) return;
    if (e.repeat && (key === 'ok' || key === 'back')) return; // held down: once is enough
    if (layer) {
      if (layer.keys(key)) return;
      if (key === 'up' || key === 'down' || key === 'left' || key === 'right') return move(layer, key);
      if (key === 'back') return layer.back();
      if (key === 'ok') { const item = focused(layer); if (item) item.click(); else focusFirst(layer); return; }
    }
    other(key, !!layer);
  });
  let x = -1, y = -1;
  document.addEventListener('mousemove', (e) => {
    // A list scrolling under a still pointer also sends this event; it must not steal the focus.
    if (e.clientX === x && e.clientY === y) return;
    x = e.clientX; y = e.clientY;
    if (first() || pinned) return;
    // Passing over something must not take the TV's keyboard away from someone who is typing; a click does.
    const at = document.activeElement;
    if (at instanceof HTMLInputElement && !at.readOnly) return;
    const layer = top(), item = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-nav]') : null;
    if (layer && item && layer.root.contains(item) && item !== document.activeElement) focusItem(item, false);
  });
  // Letters from the TV's keyboard come without keys.
  document.addEventListener('input', () => { first(); });
  document.addEventListener('wheel', (e) => {
    first();
    const box = e.target instanceof Element ? e.target.closest('[data-scroll]') : null;
    if (box) box.scrollTop += e.deltaY;
  }, { passive: true });
}
