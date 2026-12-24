import { expect, test } from 'vitest';
import { holds, ratingAge, type Rules } from '../app/src/lock';

test('reads the age in Telekom\'s ratings', () => {
  expect(['0-99', '6+', '12+', '18', '18+', '', undefined, 'x'].map((r) => ratingAge(r))).toEqual([0, 6, 12, 18, 18, null, null, null]);
});

const tv = { adult: false, radio: false }, rules: Rules = { pin: 'yes', age: '12', unrated: 'lock' };
test('locks from the chosen age on, and what has no rating', () => {
  expect(['6+', '12+', '16+', undefined].map((rating) => holds(rules, tv, { rating }))).toEqual([false, true, true, true]);
  expect(holds({ ...rules, unrated: 'allow' }, tv, undefined)).toBe(false);
  expect(holds({ ...rules, age: 'off' }, tv, { rating: '18+' })).toBe(false);
});
test('adult channels always need the PIN, radio never does', () => {
  expect(holds({ ...rules, age: 'off' }, { adult: true, radio: false })).toBe(true);
  expect(holds(rules, { adult: false, radio: true })).toBe(false);
});
test('locks nothing on an account without a PIN', () => {
  expect(holds({ ...rules, pin: 'no' }, { adult: true, radio: false }, { rating: '18+' })).toBe(false);
});
