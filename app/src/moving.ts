// Giving a favourite another place: with the arrow keys, by typing its number, or by dragging it with the pointer.
import { batch, createSignal } from 'solid-js';
import type { Channel } from '../../shared/api';
import { FAVOURITES } from './lineup';
import { focusItem, type Key, pin } from './nav';
import type { Rows } from './Rows';
import { channelsOf, moveFavourite } from './state';

export const ROW = 112;
// How far the pointer goes with OK held down before it drags: it is never still in the hand. On the handle there is less to mistake.
const DRAG = 30, DRAG_HANDLE = 8;
const EDGE = 110; // this near to the list's edge it scrolls
const LANDING = 180; // as long as the transition in style.css

const [moving, setMoving] = createSignal<string | null>(null);
/** The favourites as they were when the moving began: rows keep their place in the page, or they could not glide. */
const [listed, setListed] = createSignal<Channel[] | null>(null);
/** The same in their new order. */
const [draft, setDraft] = createSignal<Channel[]>([]);
/** The middle of the row that the pointer holds, from the list's beginning. */
const [held, setHeld] = createSignal<number | null>(null);
/** Put down, and on its way to its place. */
const [landing, setLanding] = createSignal(false);
export { landing, listed, moving };

export const placeOf = (id: string): number => draft().findIndex((c) => c.id === id);
export const isHeld = (id: string): boolean => moving() === id && held() !== null;
/** How a row is shifted from where it was. Not by its `top`: then the TV would paint the rows again for every step, which is slow with a shadow. */
export function shiftOf(id: string): string | undefined {
  if (!moving()) return undefined;
  const at = isHeld(id) ? held()! - ROW / 2 : placeOf(id) * ROW, by = at - listed()!.findIndex((c) => c.id === id) * ROW;
  return `translateY(${by}px)` + (moving() === id && !landing() ? ' rotate(-1.6deg) scale(1.03)' : '');
}

let rows: Rows | null = null;
export const useRows = (r: Rows): void => { rows = r; };
/** What the pointer does: drags with OK held down, or carries the row until the next click. */
let pointer: 'drags' | 'carries' | null = null;
/** Where OK went down; `over` once the drag has ended before OK is let go. */
let pressed: { channel: Channel; y: number; handle: boolean; over: boolean } | null = null;
let grab = 0, y = 0, timer = 0, scrolling = 0, swallow = false, keep = false;

function focusRow(id: string): void {
  // Under the pointer the list stays where it is.
  if (!pointer) rows!.show((listed() ? draft() : channelsOf(FAVOURITES)).findIndex((c) => c.id === id));
  const row = document.querySelector<HTMLElement>(`.row[data-id="${id}"]`);
  if (row) focusItem(row, !pointer);
}
function begin(c: Channel, by: typeof pointer): void {
  if (moving()) return;
  digits = '';
  pointer = by;
  const list = channelsOf(FAVOURITES).slice();
  batch(() => { setListed(list); setDraft(list); setHeld(null); setLanding(false); setMoving(c.id); });
  focusRow(c.id);
  pin(true);
}
/** Picks a channel up. With the pointer it then follows that until a click. */
export function lift(c: Channel, withPointer: boolean): void { grab = 0; begin(c, withPointer ? 'carries' : null); }

function put(to: number): void {
  const list = draft().slice(), from = placeOf(moving()!);
  if (to === from || to < 0 || to >= list.length) return;
  list.splice(to, 0, list.splice(from, 1)[0]!);
  setDraft(list);
}
/** Lets it glide into its place, and then saves it; or back to where it was. */
function land(save: boolean): void {
  if (landing()) return;
  cancelAnimationFrame(scrolling);
  scrolling = 0;
  keep = save;
  if (pressed) pressed.over = true;
  batch(() => { if (!save) setDraft(listed()!); setHeld(null); setLanding(true); });
  timer = window.setTimeout(finish, LANDING);
}
function finish(): void {
  clearTimeout(timer);
  const id = moving()!, to = placeOf(id), changed = keep && to !== listed()!.findIndex((c) => c.id === id);
  batch(() => {
    if (changed) moveFavourite(id, to);
    setMoving(null); setListed(null); setLanding(false); setHeld(null);
  });
  pin(false);
  if (rows) focusRow(id);
  pointer = null;
}

/** The keys while a channel is being moved. True: handled here. */
export function movingKey(key: Key): boolean {
  if (!moving()) return false;
  if (landing()) return true;
  if (key === 'ok') land(true);
  else if (key === 'back' || key === 'left') land(false);
  else if (key === 'up' || key === 'down') step(placeOf(moving()!) + (key === 'up' ? -1 : 1));
  else if (/^\d$/.test(key)) type(key);
  return true;
}
function step(to: number): void {
  batch(() => { setHeld(null); put(to); });
  rows!.show(placeOf(moving()!));
}
let digits = '', typing = 0;
/** Typing a number puts the channel there at once; a second digit goes on from the first. */
function type(digit: string): void {
  digits = (digits + digit).slice(-3);
  clearTimeout(typing);
  typing = window.setTimeout(() => { digits = ''; }, 1500);
  step(Math.min(Number(digits), draft().length) - 1);
}

/** OK went down on a favourite, with the pointer. */
export function press(e: MouseEvent, channel: Channel, handle: boolean): void {
  if (e.button || moving()) return;
  e.preventDefault(); // or the browser drags the logo
  const row = (e.currentTarget as Element).closest('.row')!.getBoundingClientRect();
  pressed = { channel, y: e.clientY, handle, over: false };
  grab = e.clientY - (row.top + row.height / 2);
}
/** Brings the row to the pointer, and scrolls near the list's edges. */
function follow(): void {
  scrolling = 0;
  const inside = document.querySelector('.list .rows'), box = inside?.parentElement;
  if (!inside || !box || !pointer || landing()) return;
  const edge = box.getBoundingClientRect(), before = box.scrollTop;
  const by = y < edge.top + EDGE ? y - edge.top - EDGE : y > edge.bottom - EDGE ? y - edge.bottom + EDGE : 0;
  if (by) box.scrollTop += Math.max(-EDGE, Math.min(EDGE, by)) / 8;
  const half = ROW / 2, at = Math.max(half, Math.min(draft().length * ROW - half, y - grab - inside.getBoundingClientRect().top));
  batch(() => { setHeld(at); put(Math.min(draft().length - 1, Math.floor(at / ROW))); });
  if (box.scrollTop !== before) scrolling = requestAnimationFrame(follow);
}
function onMove(e: MouseEvent): void {
  if (pressed && !pressed.over && !moving() && Math.abs(e.clientY - pressed.y) > (pressed.handle ? DRAG_HANDLE : DRAG)) begin(pressed.channel, 'drags');
  if (!moving() || !pointer || landing()) return;
  if (pointer === 'carries') {
    // Picked up with the button beside the list, it waits for the pointer to come over.
    const box = document.querySelector('.list')?.getBoundingClientRect();
    if (!box || e.clientX < box.left || e.clientX > box.right) return;
  }
  y = e.clientY;
  if (!scrolling) scrolling = requestAnimationFrame(follow);
}
function onUp(e: MouseEvent): void {
  const p = pressed;
  pressed = null;
  if (!p) return;
  if (p.over) return ignoreClick();
  if (pointer !== 'drags' || !moving()) return;
  y = e.clientY;
  cancelAnimationFrame(scrolling);
  follow();
  const still = placeOf(p.channel.id) === listed()!.findIndex((c) => c.id === p.channel.id) && Math.abs(e.clientY - p.y) < ROW / 2;
  // Hardly moved: on the row it was a click with an unsteady hand, on the handle the row stays with the pointer.
  if (still && !p.handle) { keep = false; return finish(); }
  if (still) pointer = 'carries'; else land(true);
  ignoreClick();
}
function ignoreClick(): void { swallow = true; setTimeout(() => { swallow = false; }); }
/** The click that ends a drag means nothing else, and while a row is carried any click puts it down. */
function onClick(e: MouseEvent): void {
  if (!swallow && !moving()) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (!swallow) land(true);
}
/** Listens to the pointer while the channel list is open; gives back what ends it. */
export function startDragging(): () => void {
  window.addEventListener('mousemove', onMove, true);
  window.addEventListener('mouseup', onUp, true);
  window.addEventListener('click', onClick, true);
  return () => {
    window.removeEventListener('mousemove', onMove, true);
    window.removeEventListener('mouseup', onUp, true);
    window.removeEventListener('click', onClick, true);
    cancelAnimationFrame(scrolling);
    scrolling = 0;
    pressed = rows = null;
    if (moving()) { if (!landing()) keep = false; finish(); }
  };
}
