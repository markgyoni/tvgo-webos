import { expect, test } from 'vitest';
import { due, parse, type Reminder } from '../app/src/reminders';

const MINUTE = 60000, at = (start: number): Reminder => ({ channel: '1', start: start * MINUTE, end: (start + 30) * MINUTE, title: String(start) });
test('reminds from a minute before the start until the end', () => {
  const list = [at(120), at(100)];
  expect([98, 99, 129, 130].map((m) => due(m * MINUTE, list)?.title)).toEqual([undefined, '100', '100', '120']);
});
test('forgets what is over, and does not mind broken notes', () => {
  expect(parse(JSON.stringify([at(10), at(50)]), 45 * MINUTE).map((r) => r.title)).toEqual(['50']);
  expect(parse('{', 0)).toEqual([]);
  expect(parse(null, 0)).toEqual([]);
});
