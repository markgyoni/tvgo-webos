import { globSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { texts } from '../app/src/i18n';
import { languageOf } from '../app/src/settings';
import { texts as loginTexts } from '../service/src/loginPage';
import { texts as transferTexts } from '../service/src/transfer';

test.each([['app', texts], ['login page', loginTexts], ['settings page', transferTexts]] as const)('%s: every text is in both languages', (_, { hu, en }) => {
  expect(Object.keys(en).sort()).toEqual(Object.keys(hu).sort());
  for (const [key, text] of [...Object.entries(hu), ...Object.entries(en)]) expect(text.trim(), key).not.toBe('');
});

test('no screen holds a text of its own', () => {
  const files = globSync('app/src/*.tsx');
  expect(files.length).toBeGreaterThan(3);
  for (const f of files) {
    const found = readFileSync(f, 'utf8').match(/>[^<>{}=;()&|]*\p{L}{2,}[^<>{}=;()&|]*<\/|(?:aria-label|title|alt|placeholder)="[^"]*\p{L}[^"]*"/gu) || [];
    // <Choice title="…"> takes the name of a text, which the type checks.
    expect(found.filter((x) => !/^title="(theme|accent|language|audioWish|subtitleWish|subtitleSize|startIn|pairs|ads|bannerTime|lockAge|lockUnrated)"$/.test(x)), f).toEqual([]);
  }
});

test('the first start follows the TV', () => {
  expect(['hu', 'hu-HU', 'en-GB', 'de-DE', ''].map(languageOf)).toEqual(['hu', 'hu', 'en', 'en', 'en']);
});
