import { expect, test } from 'vitest';
import { audioOrder, best, codesOf, subtitleLanguage } from '../app/src/languages';

const tracks = (...codes: string[]) => codes.map((c) => ({ language: c.replace('+', ''), description: c.endsWith('+') }));
const heard = (wish: 'last' | 'hu' | 'en', last: string | null, ...codes: string[]) => best(tracks(...codes), audioOrder(wish, last))?.language;

test('English where there is some, else the original, else Hungarian', () => {
  expect(heard('en', null, 'hu', 'en')).toBe('en');
  expect(heard('en', 'hu', 'hu', 'en-GB')).toBe('en-GB');
  expect(heard('en', null, 'hu', 'qnh', 'mul')).toBe('mul');
  expect(heard('en', null, 'hu', 'qaa', 'en')).toBe('en');
  expect(heard('en', null, 'hu', 'qnh')).toBe('hu');
  expect(heard('en', null, 'de')).toBeUndefined();
  expect(codesOf(audioOrder('en', null))).toEqual(['en', 'mul', 'qaa', 'hu']);
});
test('the last choice, or always Hungarian', () => {
  expect(heard('last', 'mul', 'hu', 'mul')).toBe('mul');
  expect(heard('last', 'mul', 'hu', 'en')).toBe('hu');
  expect(heard('last', null, 'en', 'hu')).toBe('hu');
  expect(heard('hu', 'en', 'en', 'hu')).toBe('hu');
});
test('a described track only when there is no other', () => {
  expect(best(tracks('en+', 'en'), ['en'])).toEqual({ language: 'en', description: false });
  expect(best(tracks('en+', 'hu'), ['en'])).toEqual({ language: 'en', description: true });
});
test('subtitles', () => {
  expect([subtitleLanguage('last', ''), subtitleLanguage('last', 'hu'), subtitleLanguage('en', ''), subtitleLanguage('hu', 'en')]).toEqual([null, 'hu', 'en', 'hu']);
});
