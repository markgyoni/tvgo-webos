// Builds the app and the service into dist/, for webOS 6 (Chromium 79, Node 8.12) and newer.
//   node scripts/build.js [--service-only]
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { build as esbuild } from 'esbuild';

process.chdir(new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const stamp = (from, to, more) => writeFileSync(to, JSON.stringify({ ...JSON.parse(readFileSync(from, 'utf8')), version, ...more }, null, 2) + '\n');

for (const d of ['service', 'test']) { rmSync('dist/' + d, { recursive: true, force: true }); mkdirSync('dist/' + d, { recursive: true }); }
const node = { bundle: true, platform: 'node', target: 'node8.12', external: ['webos-service'], define: { VERSION: JSON.stringify(version) }, charset: 'utf8', logLevel: 'warning' };
await esbuild({ ...node, entryPoints: ['service/src/main.ts'], outfile: 'dist/service/service.js' });
await esbuild({ ...node, entryPoints: ['all', 'fake', 'guest'].map((f) => `service/test/${f}.ts`), outdir: 'dist/test', outExtension: { '.js': '.cjs' } });
cpSync('service/certs', 'dist/service/certs', { recursive: true });
cpSync('service/services.json', 'dist/service/services.json');
stamp('service/package.json', 'dist/service/package.json');

if (!process.argv.includes('--service-only')) {
  const { build } = await import('vite');
  await build({ logLevel: 'warn' });
  await esbuild({ entryPoints: ['app/src/userScript.ts'], outfile: 'dist/app/webOSUserScripts/userScript.js', bundle: true, format: 'iife', target: 'chrome79', charset: 'utf8', logLevel: 'warning' });
  // The TV's home screen went on showing an old icon after updates: a changed picture gets another address.
  const { icon, largeIcon, splashBackground } = JSON.parse(readFileSync('app/public/appinfo.json', 'utf8')), pictures = { icon, largeIcon, splashBackground };
  for (const [key, name] of Object.entries(pictures)) {
    pictures[key] = name.replace('.', `-${createHash('md5').update(readFileSync('dist/app/' + name)).digest('hex').slice(0, 8)}.`);
    renameSync('dist/app/' + name, 'dist/app/' + pictures[key]);
  }
  stamp('app/public/appinfo.json', 'dist/app/appinfo.json', pictures);
}
