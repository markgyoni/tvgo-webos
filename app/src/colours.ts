// The app's own colour, and what follows from it: the text on it, the same as a text's colour, and the progress on it.
export interface Rgb { r: number; g: number; b: number }
/** Hue 0 to 359, saturation and lightness 0 to 100. */
export interface Hsl { h: number; s: number; l: number }
export type Accent = 'sunset' | 'telekom' | 'ocean' | 'custom';
export type Theme = 'dark' | 'black' | 'light';

export const PRESETS: Record<Exclude<Accent, 'custom'>, string> = { sunset: '#ff7a4d', telekom: '#e20074', ocean: '#3db8f5' };
/** What a custom colour can be: always strong enough to be seen as the focus. */
export const RANGE = { s: [20, 100], l: [35, 75] } as const;
// The colours that the accent is seen on, from style.css: buttons, and the page behind texts.
const RAISED: Record<Theme, string> = { dark: '#312e3a', black: '#232228', light: '#dfdbe4' }, PAGE: Record<Theme, string> = { dark: '#1a181f', black: '#0c0c0e', light: '#f5f3f6' };
const DARK_TEXT = '#1b0f0a', LIGHT_TEXT = '#ffffff';

export function rgbOf(hex: string): Rgb { const n = parseInt(hex.slice(1), 16); return { r: n >> 16, g: (n >> 8) & 255, b: n & 255 }; }
export function hexOf({ h, s, l }: Hsl): string {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const part = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return '#' + part(0) + part(8) + part(4);
}
export function hslOf(hex: string): Hsl {
  const { r, g, b } = rgbOf(hex), max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255, d = max - min, l = (max + min) / 2;
  const h = !d ? 0 : max === r / 255 ? ((g - b) / 255 / d + 6) % 6 : max === g / 255 ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4;
  return { h: Math.round(h * 60) % 360, s: d ? Math.round((d / (1 - Math.abs(2 * l - 1))) * 100) : 0, l: Math.round(l * 100) };
}
function light(hex: string): number {
  const { r, g, b } = rgbOf(hex), part = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));
  return 0.2126 * part(r) + 0.7152 * part(g) + 0.0722 * part(b);
}
/** As WCAG counts it: 1 for the same, 21 for black on white. */
export function contrast(a: string, b: string): number { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

/** The colour itself, or lighter (darker) until it stands out enough. */
function until(hex: string, ground: string, enough: number): string {
  const by = light(ground) < 0.2 ? 1 : -1, c = hslOf(hex);
  let now = hex;
  while (contrast(now, ground) < enough && c.l > 0 && c.l < 100) { c.l += by; now = hexOf(c); }
  return now;
}

/** The values of style.css that follow the chosen colour. */
export function variables(colour: string, theme: Theme): Record<string, string> {
  const accent = until(colour, RAISED[theme], 1.6), on = contrast(accent, LIGHT_TEXT) >= 4 ? LIGHT_TEXT : DARK_TEXT, { r, g, b } = rgbOf(accent), o = rgbOf(on);
  return {
    '--accent': accent, '--on-accent': on, '--mark': until(accent, PAGE[theme], 5), '--video-mark': until(accent, PAGE.dark, 5),
    '--glow': `rgba(${r}, ${g}, ${b}, ${theme === 'light' ? 0.12 : 0.16})`, '--chosen': `rgba(${r}, ${g}, ${b}, .18)`, '--on-accent-track': `rgba(${o.r}, ${o.g}, ${o.b}, .3)`,
  };
}
