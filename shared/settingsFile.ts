// The file that settings are exported to. It holds only what is kept on the TV: nothing of the login, nor what is on the Telekom account.
/** Grows when a saved setting changes its form; STEPS then needs the way from the one before. */
export const FORMAT = 1;
export const FILE_LIMIT = 100000;
/** Versions up to 0.2.1 wrote it with a capital W, so its case is ignored when a file is read. */
const APP = 'TVGO-webOS';

/** Settings as they are saved on the TV, by their names. */
export type Saved = Record<string, string>;
/** STEPS[0] turns format 1 into format 2, and so on. For the TV's own settings and for files. */
const STEPS: ((s: Saved) => Saved)[] = [];
export const upgrade = (s: Saved, from: number, steps = STEPS): Saved => steps.slice(from - 1).reduce((now, step) => step(now), s);

export type FileProblem = 'fileForeign' | 'fileNewer';

export function writeFile(settings: Saved): string {
  return JSON.stringify({ app: APP, format: FORMAT, saved: new Date().toISOString(), settings }, null, 2) + '\n';
}

export function readFile(text: string): { settings: Saved } | { problem: FileProblem } {
  let d: { app?: unknown; format?: unknown; settings?: unknown } | null = null;
  try { d = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) { /* not even JSON */ }
  const format = d && d.format, settings = d && d.settings;
  if (!d || String(d.app).toLowerCase() !== APP.toLowerCase() || typeof format !== 'number' || format < 1 || format % 1 || !settings || typeof settings !== 'object') return { problem: 'fileForeign' };
  if (format > FORMAT) return { problem: 'fileNewer' };
  const all = settings as Record<string, unknown>;
  if (Object.keys(all).some((k) => typeof all[k] !== 'string')) return { problem: 'fileForeign' };
  return { settings: upgrade(all as Saved, format) };
}
