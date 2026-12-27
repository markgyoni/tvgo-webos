import { expect, test } from 'vitest';
import type { Channel } from '../shared/api';
import { placeForNew } from '../shared/order';
import { ALL, beside, byNumber, FAVOURITES, HIDDEN, members, moved, RADIO } from '../app/src/lineup';

const channel = (number: number, genre: string, more: Partial<Channel> = {}) => ({ id: 'c' + number, number, genres: [genre], radio: false, ...more }) as Channel;
const ids = (list: Channel[]) => list.map((c) => c.id).join();
const film = channel(3, 'Film'), news = channel(8, 'News'), late = channel(112, 'Film'), radio = channel(900, 'Film', { radio: true });
const lineup = { channels: byNumber([late, radio, news, film]), favourites: [late, film], hidden: [channel(5, 'Film')] };

test('each category has its channels, by number; favourites keep their own order', () => {
  expect(ids(members(ALL, lineup))).toBe('c3,c8,c112,c900');
  expect(ids(members('Film', lineup))).toBe('c3,c112');
  expect(ids(members(RADIO, lineup))).toBe('c900');
  expect(ids(members(HIDDEN, lineup))).toBe('c5');
  expect(ids(members(FAVOURITES, lineup))).toBe('c112,c3');
  expect(members('Gone', lineup)).toEqual([]);
});
test('goes round and round', () => {
  const list = lineup.channels, by = (at: number, n: number) => beside(list, at, n, 0, false)?.id;
  expect([by(0, 1), by(3, 1), by(0, -1), by(3, 2)]).toEqual(['c8', 'c3', 'c900', 'c8']);
  expect(beside([film], 0, 1, 3, false)).toBe(film);
  expect(beside([film], 0, -1, 3, false)).toBe(film);
  expect(beside([], 0, 1, 3, false)).toBe(undefined);
});
test('goes on from where a channel outside the list would be', () => {
  const list = lineup.channels, by = (number: number, n: number, own = false) => beside(list, -1, n, number, own)?.id;
  expect([by(5, 1), by(5, 2), by(5, -1), by(1, -1), by(950, 1), by(950, -1)]).toEqual(['c8', 'c112', 'c3', 'c900', 'c3', 'c900']);
  // Favourites are not in the order of these numbers: the first one, or the last.
  expect([by(5, 1, true), by(5, -1, true)]).toEqual(['c3', 'c900']);
});
test('moves a channel', () => {
  expect(ids(moved(lineup.channels, 'c900', 'c8'))).toBe('c3,c900,c8,c112');
  expect(ids(moved(lineup.channels, 'c3', null))).toBe('c8,c112,c900,c3');
});
test('a new favourite goes after the others', () => {
  const order = ['a', 'b', 'c', 'd'];
  expect(placeForNew(order, ['b', 'c', 'a'], 'a')).toBe('d');
  expect(placeForNew(order, ['d', 'a'], 'a')).toBe(null);
  expect(placeForNew(order, ['a', 'c'], 'c')).toBe(undefined);
  expect(placeForNew(order, ['a'], 'a')).toBe(undefined);
});
