import { beforeEach, expect, test, vi } from 'vitest';
import { FORMAT, readFile, upgrade, writeFile } from '../shared/settingsFile';

const saved = new Map<string, string>();
beforeEach(() => { saved.clear(); vi.resetModules(); });
vi.stubGlobal('localStorage', {
  getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => { saved.set(k, v); }, key: (i: number) => [...saved.keys()][i] ?? null, get length() { return saved.size; },
});
/** The app's settings as after a start with what is saved. */
async function start(values: Record<string, string>) {
  saved.clear();
  Object.entries(values).forEach(([k, v]) => saved.set(k, v));
  vi.resetModules();
  const followed = await import('../app/src/followed');
  return { ...await import('../app/src/settings'), ...followed };
}
const MINE = { theme: 'light', accent: 'custom', custom: '10,50,50', lockAge: '16', series: '[{"id":"s1","title":"Kvíz"}]', audio: 'en', subtitles: '' };

test('what one TV exports, another one takes over', async () => {
  const file = writeFile((await start({ ...MINE, last: '7', keys: '["k"]', reminders: '[1]', channels: '[]', hasPin: 'yes' })).exported());
  // Neither what is on the account nor what belongs to this TV alone.
  for (const key of ['last', 'keys', 'reminders', 'channels', 'hasPin']) expect(file).not.toContain(`"${key}":`);
  const other = await start({}), read = readFile(file);
  if ('problem' in read) throw new Error(read.problem);
  const keys = other.changes(read.settings)!;
  expect(other.namesOf(keys).sort()).toEqual(['accent', 'audio', 'followedSeries', 'lock', 'subtitles', 'theme']);
  other.take(read.settings, keys);
  expect(Object.fromEntries(Object.keys(MINE).map((k) => [k, saved.get(k)]))).toEqual(MINE);
  expect([other.theme(), other.custom(), other.follows('s1')]).toEqual(['light', { h: 10, s: 50, l: 50 }, true]);
  expect(other.changes(read.settings)).toEqual([]);
});

test('refuses a file that holds what cannot be, as a whole', async () => {
  const s = await start({});
  for (const bad of [{ theme: 'pink' }, { custom: '999,1,1' }, { series: 'null' }, { series: '""' }, { series: '[{"id":1}]' }, { theme: 'light', lockAge: '3' }, { unknown: 'x' }, {}]) expect(s.changes(bad as Record<string, string>), JSON.stringify(bad)).toBeNull();
  expect(s.changes({ theme: 'light', fromTheFuture: 'x' })).toEqual(['theme']);
});

test('tells foreign and newer files from its own', () => {
  for (const text of ['', '{', 'null', '[]', '{"app":"other","format":1,"settings":{}}', '{"app":"TVGO-webOS","format":0,"settings":{}}', '{"app":"TVGO-webOS","format":1,"settings":{"theme":5}}']) expect(readFile(text), text).toEqual({ problem: 'fileForeign' });
  expect(readFile(JSON.stringify({ app: 'TVGO-webOS', format: FORMAT + 1, settings: {} }))).toEqual({ problem: 'fileNewer' });
  expect(readFile('\uFEFF' + writeFile({ theme: 'dark' }))).toEqual({ settings: { theme: 'dark' } });
  expect(readFile(writeFile({ theme: 'dark' }).replace('webOS', 'WEBOS')), 'the name in another case').toEqual({ settings: { theme: 'dark' } });
});

test('brings older settings up to date, one format at a time', () => {
  const steps = [(s: Record<string, string>) => ({ ...s, a: s.a + '2' }), (s: Record<string, string>) => ({ ...s, a: s.a + '3' })];
  expect(upgrade({ a: '1' }, 1, steps)).toEqual({ a: '123' });
  expect(upgrade({ a: '1' }, 2, steps)).toEqual({ a: '13' });
  expect(upgrade({ a: '1' }, 3, steps)).toEqual({ a: '1' });
});

test('keeps the size of the card within its limits', async () => {
  const s = await start({ cardBottom: '9999', cardPadding: '40' });
  expect([s.cardBottom(), s.cardPadding()]).toEqual([60, 40]);
  s.setCardBottom(-10); s.setCardPadding(500);
  expect([s.cardBottom(), saved.get('cardBottom'), s.cardPadding(), saved.get('cardPadding')]).toEqual([0, '0', 60, '60']);
  expect(s.changes({ cardBottom: '100' })).toEqual(['cardBottom']);
  for (const bad of ['', '-1', '161', '1.5', 'x']) expect(s.changes({ cardBottom: bad }), bad).toBeNull();
});

test('damaged notes do not stop the app', async () => {
  const s = await start({ theme: 'x', accent: '', custom: 'a,b', series: '[null,{"id":"s","title":"T"}]' });
  expect([s.theme(), s.accent(), s.followed()]).toEqual(['dark', 'magenta', [{ id: 's', title: 'T' }]]);
  for (const bad of ['null', '5', '{', '"ab"', '{"length":2}']) expect(s.listIn(bad, () => true), bad).toEqual([]);
  expect(s.listIn('[null,"a",3]', (x) => typeof x === 'string')).toEqual(['a']);
});
