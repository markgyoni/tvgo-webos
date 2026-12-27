// Runs the service's tests on each Node version the TVs have. Node is downloaded once, from nodejs.org.
//   node scripts/nodes.js [--guest]   --guest checks the real Telekom calls that need no login instead
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const VERSIONS = ['8.12.0', '12.21.0', '12.22.0', '16.19.0', '16.20.0', '20.12.2'];
const [os, exe] = { win32: ['win', 'node.exe'], darwin: ['darwin', 'bin/node'], linux: ['linux', 'bin/node'] }[process.platform];
const cache = join(homedir(), '.cache', 'tvgo-webos');
const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); };

async function node(v) {
  // Old versions have no build for Apple's own chips; x64 runs there through Rosetta.
  const name = `node-v${v}-${os}-x64`, bin = join(cache, name, exe);
  if (existsSync(bin)) return bin;
  console.log('downloading', name);
  const file = name + (os === 'win' ? '.zip' : '.tar.gz'), from = `https://nodejs.org/dist/v${v}/`;
  const [data, sums] = await Promise.all([get(from + file), get(from + 'SHASUMS256.txt')]);
  const hash = createHash('sha256').update(data).digest('hex');
  if (!sums.toString().includes(`${hash}  ${file}`)) throw new Error('wrong checksum: ' + file);
  const part = join(cache, 'part-' + name);
  mkdirSync(part, { recursive: true });
  writeFileSync(join(part, file), data);
  // Windows has its own tar, which reads zip; Git's does not.
  execFileSync(os === 'win' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar', ['-xf', file], { cwd: part });
  renameSync(join(part, name), join(cache, name));
  return bin;
}

const test = new URL(process.argv.includes('--guest') ? '../dist/test/guest.cjs' : '../dist/test/all.cjs', import.meta.url);
const file = test.pathname.replace(/^\/(\w:)/, '$1');
const run = async (v, i) => {
  const bin = await node(v);
  return new Promise((ok) => {
    let out = '';
    const p = spawn(bin, [decodeURI(file)], { env: { ...process.env, TEST_PORT: String(47820 + i * 3) } });
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => { console.log(`--- node ${v}\n${out.trimEnd()}`); ok(code === 0); });
  });
};
const results = await Promise.all(VERSIONS.map(run));
process.exit(results.every(Boolean) ? 0 : 1);
