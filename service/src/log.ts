import * as fs from 'fs';

const KEPT = 400;

/** Tokens must never reach the log. */
export function mask(text: string): string {
  return text
    .replace(/((?:access|refresh)_token=)[^&\s]+/g, '$1***')
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '***');
}

export type Log = (message: unknown) => void;
export interface Journal extends Log {
  /** The last lines that tell of trouble, the newest first. */
  troubles(): string[];
}
const TROUBLE = /error|trouble|fail|refused|not |no full hd|no widevine|HTTP [45]\d\d|timed? ?out/i, SHOWN = 10;

export function createLog(file?: string, print?: boolean): Journal {
  const lines: string[] = [];
  const log = (message: unknown) => {
    const line = new Date().toISOString() + ' ' + mask(String(message));
    lines.push(line);
    if (lines.length > KEPT) lines.shift();
    if (file) {
      try { fs.writeFileSync(file, lines.join('\n') + '\n'); } catch (e) { /* a full disk must not stop playback */ }
    }
    if (print) console.log(line);
  };
  return Object.assign(log, { troubles: () => lines.filter((l) => TROUBLE.test(l)).slice(-SHOWN).reverse().map((l) => l.slice(0, 220)) });
}
