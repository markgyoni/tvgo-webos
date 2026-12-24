import * as fs from 'fs';

const KEPT = 400;

/** Tokens must never reach the log. */
export function mask(text: string): string {
  return text
    .replace(/((?:access|refresh)_token=)[^&\s]+/g, '$1***')
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '***');
}

export type Log = (message: unknown) => void;

export function createLog(file?: string, print?: boolean): Log {
  const lines: string[] = [];
  return (message) => {
    const line = new Date().toISOString() + ' ' + mask(String(message));
    lines.push(line);
    if (lines.length > KEPT) lines.shift();
    if (file) {
      try { fs.writeFileSync(file, lines.join('\n') + '\n'); } catch (e) { /* a full disk must not stop playback */ }
    }
    if (print) console.log(line);
  };
}
