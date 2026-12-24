import { expect, test } from 'vitest';
import { contrast, hexOf, hslOf, PRESETS, RANGE, type Theme, variables } from '../app/src/colours';
import { savedColour } from '../app/src/settings';

test('colours survive being taken apart', () => {
  for (const hex of Object.values(PRESETS)) expect(contrast(hexOf(hslOf(hex)), hex)).toBeLessThan(1.05);
  expect(hexOf({ h: 0, s: 100, l: 50 })).toBe('#ff0000');
  expect(hslOf('#808080')).toEqual({ h: 0, s: 0, l: 50 });
});

test('the presets are used as they are', () => {
  for (const theme of ['dark', 'black', 'light'] as const) for (const hex of Object.values(PRESETS)) if (theme !== 'light') expect(variables(hex, theme)['--accent']).toBe(hex);
  expect(variables(PRESETS.telekom, 'dark')['--on-accent']).toBe('#ffffff');
  expect(variables(PRESETS.sunset, 'dark')['--on-accent']).toBe('#1b0f0a');
});

test('every colour that can be chosen can be read, and stands out in focus', () => {
  const ground: Record<Theme, [string, string]> = { dark: ['#312e3a', '#1a181f'], black: ['#232228', '#0c0c0e'], light: ['#dfdbe4', '#f5f3f6'] };
  for (const theme of ['dark', 'black', 'light'] as const) for (let h = 0; h < 360; h += 15) for (const s of [RANGE.s[0], 60, RANGE.s[1]]) for (let l = RANGE.l[0]; l <= RANGE.l[1]; l += 5) {
    const v = variables(hexOf({ h, s, l }), theme), name = [theme, h, s, l].join();
    expect(contrast(v['--accent']!, v['--on-accent']!), name).toBeGreaterThanOrEqual(4);
    expect(contrast(v['--accent']!, ground[theme][0]), name).toBeGreaterThanOrEqual(1.6);
    expect(contrast(v['--mark']!, ground[theme][1]), name).toBeGreaterThanOrEqual(5);
  }
});

test('a saved colour that makes no sense is left out', () => {
  expect(savedColour('200,50,50')).toEqual({ h: 200, s: 50, l: 50 });
  for (const bad of [null, '', '1,2', '400,50,50', '200,50,99', 'a,b,c']) expect(savedColour(bad)).toEqual(hslOf(PRESETS.telekom));
});
