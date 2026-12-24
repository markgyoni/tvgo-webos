import { expect, test } from 'vitest';
import { breakAt } from '../app/src/breakAt';
import { parse } from '../app/src/followed';
import { findBreaks, frames, plus, stillness } from '../service/src/breaks';

/** Pieces of four seconds; `still` tells how many seconds of one are still. */
const pieces = (minutes: number, still: (minute: number, i: number) => number) => Array.from({ length: minutes * 15 }, (_, i) => ({ at: i * 4, length: 4, still: still(i / 15, i) }));
const ads = (i: number) => (i % 3 ? 0 : i % 2 ? .3 : 1);

test('finds a break where still pictures come one after the other', () => {
  const found = findBreaks(pieces(60, (m, i) => (m >= 20 && m < 26 ? ads(i) : 0)));
  expect(found).toHaveLength(1);
  expect(Math.abs(found[0]!.from - 1200)).toBeLessThan(20);
  expect(Math.abs(found[0]!.to - 1560)).toBeLessThan(20);
  expect(found[0]!.open).toBe(false);
});
test('leaves alone what is no break', () => {
  expect(findBreaks([])).toEqual([]);
  expect(findBreaks(pieces(60, () => 0)), 'a film').toEqual([]);
  expect(findBreaks(pieces(60, (_, i) => (i % 100 ? 0 : 1))), 'a still picture now and then').toEqual([]);
  expect(findBreaks(pieces(60, (m) => (m >= 58.9 && m < 59.4 ? 1 : 0))).filter((b) => !b.open), 'the titles at the end').toEqual([]);
  expect(findBreaks(pieces(60, (_, i) => ads(i))), 'a cartoon').toEqual([]);
});
test('a break may still be going on', () => {
  expect(findBreaks(pieces(30, (m, i) => (m >= 25 ? ads(i) : 0))).map((b) => b.open)).toEqual([true]);
});
test('reads the sizes of the frames', () => {
  const trun = Buffer.alloc(20 + 3 * 8);
  trun.writeUInt32BE(trun.length, 0);
  trun.write('trun', 4);
  trun.writeUInt32BE(0x000301, 8); // an offset, and for each frame its length and size
  trun.writeUInt32BE(3, 12);
  [5000, 60, 61].forEach((size, i) => trun.writeUInt32BE(size, 24 + i * 8));
  const head = Buffer.concat([Buffer.from('....moof'), trun]);
  expect(frames(head)).toEqual([5000, 60, 61]);
  expect(stillness([5000, 60, 61, 900], 4)).toBe(2);
  expect(frames(head.subarray(0, 40)), 'cut short').toBe(null);
  expect(frames(Buffer.from('nothing here at all')), 'something else').toBe(null);
});
test('counts further than JavaScript can', () => {
  expect(plus('17981345195057420', 40000000)).toBe('17981345235057420');
  expect(plus('1999999999999', 1)).toBe('2000000000000');
  expect(plus('5', 7)).toBe('12');
});
test('offers to skip only while it is worth it', () => {
  const list = [{ from: 100000, to: 200000 }];
  expect([99999, 100000, 194000, 196000].map((at) => !!breakAt(at, list))).toEqual([false, true, true, false]);
});
test('reads the followed series, whatever was saved', () => {
  expect(parse(null)).toEqual([]);
  expect(parse('{')).toEqual([]);
  expect(parse('[{"id":"s1","title":"A"},{"id":""}]')).toEqual([{ id: 's1', title: 'A' }]);
});
