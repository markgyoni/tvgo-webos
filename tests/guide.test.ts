import { expect, test } from 'vitest';
import type { Programme } from '../shared/api';
import { BLOCK, fill } from '../app/src/blocks';
import { dayName } from '../app/src/i18n';

const p = (start: number, end: number) => ({ start: start * BLOCK, end: end * BLOCK, title: 'x' }) as Programme;
const shape = (programmes: Programme[], from: number, to: number) =>
  fill(programmes, from * BLOCK, to * BLOCK).map((c) => `${c.start / BLOCK}-${c.end / BLOCK}${c.programme ? '' : ' empty'}`);

test('a row has no holes', () => {
  expect(shape([p(.5, 1), p(1.5, 1.75)], 0, 2)).toEqual(['0-0.5 empty', '0.5-1', '1-1.5 empty', '1.5-1.75', '1.75-2 empty']);
  expect(shape([], 0, 3)).toEqual(['0-1 empty', '1-2 empty', '2-3 empty']);
});

test('programmes over the edges stay whole, and overlapping ones are left out', () => {
  expect(shape([p(-1, .5), p(.25, .5), p(.5, 3)], 0, 1)).toEqual(['-1-0.5', '0.5-3']);
});

test('names days', () => {
  const today = new Date(2026, 11, 24).getTime(), day = (n: number) => dayName(new Date(2026, 11, 24 + n).getTime(), today);
  expect([day(0), day(-1), day(1), day(2)]).toEqual(['Today, 24 Dec', 'Yesterday, 23 Dec', 'Tomorrow, 25 Dec', 'Saturday, 26 Dec']);
});
