// Chromium of the same version as each webOS browser, downloaded once from Google.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const snapshot = (n) => `https://commondatastorage.googleapis.com/chromium-browser-snapshots/Win_x64/${n}/chrome-win.zip`;
const release = (v) => `https://storage.googleapis.com/chrome-for-testing-public/${v}/win64/chrome-win64.zip`;
export const BROWSERS = [
  { tv: 'webOS 6', chromium: 79, url: snapshot(706915) },
  { tv: 'webOS 22', chromium: 87, url: snapshot(812845) },
  { tv: 'webOS 23', chromium: 94, url: snapshot(911519) },
  { tv: 'webOS 24', chromium: 108, url: snapshot(1058931) },
  { tv: 'webOS 25', chromium: 120, url: release('120.0.6099.109') },
  { tv: 'webOS 26', chromium: 132, url: release('132.0.6834.83') },
];

export async function browser({ chromium, url }) {
  const cache = join(homedir(), '.cache', 'tvgo-webos'), dir = join(cache, 'chromium-' + chromium);
  const exe = join(dir, url.includes('win64/') ? 'chrome-win64' : 'chrome-win', 'chrome.exe');
  if (existsSync(exe)) return exe;
  if (process.platform !== 'win32') throw new Error('Only set up for Windows so far');
  console.log('downloading Chromium', chromium);
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const part = join(cache, 'part-chromium-' + chromium);
  mkdirSync(part, { recursive: true });
  writeFileSync(join(part, 'chrome.zip'), Buffer.from(await r.arrayBuffer()));
  execFileSync(join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', 'chrome.zip'], { cwd: part });
  rmSync(join(part, 'chrome.zip'));
  renameSync(part, dir);
  return exe;
}
