// The guide's data for the grid: 3-hour blocks from the service, and rows without holes.
import { createSignal } from 'solid-js';
import type { Programme } from '../../shared/api';
import { api, log } from './api';

export const HOUR = 3600000, DAY = 24 * HOUR;
export const BLOCK = 3 * HOUR;
const KEPT = 16, FRESH = HOUR, AGAIN = 10000;

/** A programme, or a stretch of time without one. */
export type Cell = Pick<Programme, 'start' | 'end'> & { programme: Programme | null };

// The same object each time, so that what is on screen is not drawn again.
const cellOf = new WeakMap<Programme, Cell>();
function filled(programme: Programme): Cell {
  let cell = cellOf.get(programme);
  if (!cell) cellOf.set(programme, cell = { start: programme.start, end: programme.end, programme });
  return cell;
}

/** Covers a time from end to end: programmes, and empty cells of at most one block between them. */
export function fill(programmes: Programme[], from: number, to: number): Cell[] {
  const cells: Cell[] = [];
  const empty = (start: number, end: number) => {
    for (let s = start; s < end;) {
      const e = Math.min(end, (Math.floor(s / BLOCK) + 1) * BLOCK);
      cells.push({ start: s, end: e, programme: null });
      s = e;
    }
  };
  let at = from;
  programmes.forEach((p) => {
    if (p.end <= at || p.start >= to) return;
    if (p.start > at) empty(at, p.start);
    cells.push(filled(p));
    at = p.end;
  });
  if (at < to) empty(at, to);
  return cells;
}

interface Loaded { at: number; channels: Record<string, Programme[]> | null }
const blocks = new Map<number, Loaded>();
const [version, setVersion] = createSignal(0);
export const blockOf = (time: number): number => Math.floor(time / BLOCK) * BLOCK;

/** Loads the blocks between two times, unless they are here. */
export function need(from: number, to: number): void {
  for (let start = blockOf(from); start < to; start += BLOCK) {
    const known = blocks.get(start), now = Date.now();
    if (known && now - known.at < (known.channels ? FRESH : AGAIN)) { blocks.delete(start); blocks.set(start, known); continue; }
    const loading: Loaded = { at: now, channels: known ? known.channels : null };
    blocks.delete(start);
    blocks.set(start, loading);
    if (blocks.size > KEPT) blocks.delete(blocks.keys().next().value!);
    api.guide(start, start + BLOCK).then((channels) => { loading.channels = channels; setVersion((v) => v + 1); }, (e: Error) => log('guide: ' + e.message));
  }
}
export function isLoaded(time: number): boolean { version(); return !!blocks.get(blockOf(time))?.channels; }

/** One channel's row between two times, from what is loaded. */
export function row(id: string, from: number, to: number): Cell[] {
  version();
  const start = blockOf(from), programmes: Programme[] = [];
  let end = start;
  for (; end < to; end += BLOCK) {
    // One that spans two blocks is in both.
    (blocks.get(end)?.channels?.[id] || []).forEach((p) => { if (!programmes.length || p.start >= programmes[programmes.length - 1]!.end) programmes.push(p); });
  }
  return fill(programmes, start, end).filter((c) => c.end > from && c.start < to);
}
