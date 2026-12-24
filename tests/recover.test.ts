import { expect, test } from 'vitest';
import { retryDelay, Watchdog } from '../app/src/recover';

test('waits for the network for as long as it takes', () => {
  expect([0, 1, 2, 3, 4, 5, 500].map((n) => retryDelay('network', n))).toEqual([1, 2, 4, 8, 15, 15, 15]);
});

test('gives up on other trouble after three tries, and at once when nothing can help', () => {
  expect([0, 1, 2, 3].map((n) => retryDelay('passing', n))).toEqual([1, 3, 8, null]);
  expect(retryDelay('final', 0)).toBeNull();
});

const run = (w: Watchdog, from: number, to: number, position: (s: number) => number, playing = true) => {
  const seen: string[] = [];
  for (let s = from; s <= to; s++) { const r = w.check(s * 1000, position(s), playing); if (r !== 'fine') seen.push(`${r} at ${s}`); }
  return seen;
};

test('notices a picture that stands still, once every twelve seconds', () => {
  const w = new Watchdog();
  expect(run(w, 1, 30, (s) => s)).toEqual([]);
  expect(w.still).toBe(0);
  w.check(35000, 30, true);
  expect(w.still).toBe(5000);
  expect(run(w, 36, 56, () => 30)).toEqual(['stuck at 43', 'stuck at 56']);
});

test('leaves a picture alone that is not meant to move', () => {
  expect(run(new Watchdog(), 1, 100, () => 5, false)).toEqual([]);
});

test('notices that the TV was in standby', () => {
  const w = new Watchdog();
  run(w, 1, 10, (s) => s);
  expect(w.check(3600000, 10, true)).toBe('slept');
  expect(w.check(3601000, 10, true)).toBe('fine');
});
