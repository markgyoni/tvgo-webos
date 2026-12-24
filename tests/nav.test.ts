import { expect, test } from 'vitest';
import { type Box, keyOf, nearest } from '../app/src/nav';

const box = (left: number, top: number, width = 100, height = 50): Box => ({ left, top, right: left + width, bottom: top + height });

test('goes to the next one in a list, and stops at its ends', () => {
  const list = [box(0, 0), box(0, 50), box(0, 100)];
  expect(nearest(list[0]!, list.slice(1), 'down')).toBe(0);
  expect(nearest(list[2]!, list.slice(0, 2), 'up')).toBe(1);
  expect(nearest(list[0]!, list.slice(1), 'up')).toBe(-1);
  expect(nearest(list[0]!, list.slice(1), 'right')).toBe(-1);
});

test('prefers what is straight ahead to what is nearer but aside', () => {
  expect(nearest(box(0, 0), [box(300, 0), box(110, 120)], 'right')).toBe(0);
});

test('still reaches something aside when nothing is ahead', () => {
  expect(nearest(box(0, 0), [box(400, 200)], 'right')).toBe(0);
});

test('crosses from one wide button to the one closest below its middle', () => {
  expect(nearest(box(0, 0, 300), [box(0, 60), box(100, 60), box(200, 60)], 'down')).toBe(1);
});

test('knows the keys of the remote', () => {
  expect([13, 461, 33, 34, 37, 48, 57, 105].map(keyOf)).toEqual(['ok', 'back', 'channelUp', 'channelDown', 'left', '0', '9', '9']);
  expect(keyOf(65)).toBeNull();
});
