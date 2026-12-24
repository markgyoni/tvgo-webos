import { expect, test } from 'vitest';
import type { Channel, Programme } from '../shared/api';
import { once, onlyHd, twins } from '../app/src/twins';

const list = (...names: string[]) => names.map((name, i) => ({ id: name, name, number: i, radio: / R$/.test(name) }) as Channel);
// As Telekom names them.
const PAIRS: [string, string][] = [['RTL HD', 'RTL'], ['TV2 HD', 'TV2'], ['Super TV2 HD', 'Super TV2'], ['Film+ HD', 'Film+'], ['Film4 HD', 'Film4'], ['Duna HD', 'Duna TV'], ['Duna World HD', 'Duna World'],
  ['Nat. Geographic HD', 'National Geographic'], ['Nat. Geo. Wild HD', 'Nat Geo Wild'], ['Discovery HD', 'Discovery Channel'], ['Travel Channel HD', 'Travel'], ['Eurosport 1 HD', 'Eurosport'],
  ['Eurosport 2 HD', 'Eurosport 2'], ['Sport2 HD', 'Sport 2'], ['Spíler1 TV HD', 'Spíler1 TV'], ['OzoneTV HD', 'OzoneTv'], ['F & H HD', 'F & H'], ['Euronews HD', 'Euronews'], ['TV Paprika HD', 'TV Paprika']];
const ALONE = ['MTV', '1+1', 'TV2 Kids', 'TV2 Séf', 'RTL GOLD', 'RTL DE', 'ID Discovery', 'Film Mánia', 'TravelXP HD', 'ATV Extra', 'M4 Sport HD', 'TV5 Monde', 'Kanapé TV', 'Viasat Explore'];

test('finds the HD twin of every channel that has one, and of no other', () => {
  const found = twins(list(...PAIRS.map((p) => p[0]), ...PAIRS.map((p) => p[1]), ...ALONE));
  expect([...found].map(([id, c]) => [c.id, id])).toEqual(PAIRS);
});
test('shows one of each, without HD in the name', () => {
  expect(onlyHd(list('RTL HD', 'MTV', 'RTL', 'TravelXP HD')).map((c) => [c.id, c.name])).toEqual([['RTL HD', 'RTL'], ['MTV', 'MTV'], ['TravelXP HD', 'TravelXP']]);
});
test('finds a programme once when both channels have it', () => {
  const at = (channel: string, start: number) => ({ channel, programme: { start } as Programme });
  expect(once([at('RTL', 1), at('RTL HD', 1), at('RTL', 2), at('MTV', 1)], list('RTL HD', 'RTL', 'MTV'))).toEqual([at('RTL HD', 1), at('RTL', 2), at('MTV', 1)]);
});
