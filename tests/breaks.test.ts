import { expect, test } from 'vitest';
import { breakAt } from '../app/src/breakAt';
import { parse } from '../app/src/followed';
import { plus } from '../service/src/breaks';
import { breaksIn, cuts, frames, repeats } from '../service/src/repeats';

const S = 25;
/** Cuts at times that only depend on `seed`, a second or so apart, from one time to another in seconds. */
function shown(seed: number, from: number, to: number): number[] {
  const out: number[] = [];
  let x = seed * 7919 + 13;
  for (let i = 0; i < 5; i++) x = (x * 48271) % 2147483647;
  for (let t = from * S + 10; t < to * S - 5; t += 8 + x % 90) { out.push(t); x = (x * 48271) % 2147483647; }
  return out;
}
// Five spots of a minute, each hour in another order.
const spots = (ads: number, n: number) => [0, 1, 2, 3, 4].reduce<number[]>((all, i) => all.concat(shown(ads * 10 + (i * (n % 4 + 1)) % 5, n * 3600 + 1200 + i * 60, n * 3600 + 1260 + i * 60)), []);
const hour = (n: number, ads: number, seed = 100 + n) => [...shown(seed, n * 3600, n * 3600 + 1200), ...spots(ads, n), ...shown(seed + 50, n * 3600 + 1500, n * 3600 + 3600)];
const near = (a: number, seconds: number) => expect(Math.abs(a / S - seconds)).toBeLessThan(5);

test('finds what is shown again', () => {
  const found = breaksIn([repeats(hour(0, 1), hour(0, 1)), repeats(hour(0, 1), hour(6, 1))]);
  expect(found).toHaveLength(1);
  near(found[0]!.from, 1200);
  near(found[0]!.to, 1500);
});
test('leaves alone what is shown once', () => {
  expect(repeats([], [])).toEqual([]);
  expect(breaksIn([repeats(hour(0, 1), hour(0, 1)), repeats(hour(0, 1), hour(5, 2))])).toEqual([]);
});
test('a programme shown again is no advertising', () => {
  expect(breaksIn([repeats(hour(0, 1, 7), hour(9, 2, 7))])).toEqual([]);
});
test('a title song next to a break is not skipped with it', () => {
  const part = (from: number, to: number) => ({ from: from * S, to: to * S, by: 1e6 });
  expect(breaksIn([[part(100, 200), part(200, 300), part(350, 390)]])).toEqual([{ from: 100 * S, to: 300 * S }]);
  expect(breaksIn([[part(100, 200), part(200, 300), part(310, 390)]])).toEqual([{ from: 100 * S, to: 390 * S }]);
});
test('sees scene cuts, not key frames', () => {
  const sizes = (cut: number) => Array.from({ length: 100 }, (_, i) => (i === cut || i % 25 === 0 ? 12000 : 1500));
  expect(cuts([30, 60, 10].map((cut, i) => ({ at: i * 100, length: 100, sizes: sizes(cut) })))).toEqual([30, 160, 210]);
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
