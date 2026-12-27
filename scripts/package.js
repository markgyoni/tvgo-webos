// Builds the app and packs it into dist/*.ipk. Needs LG's webOS CLI: npm install --global @webos-tools/cli
import { execSync } from 'node:child_process';
import { globSync, rmSync } from 'node:fs';

process.chdir(new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
execSync('node scripts/build.js', { stdio: 'inherit' });
globSync('dist/*.ipk').forEach((f) => rmSync(f));
// The app is already minified; LG's own minifier may not know its syntax.
execSync('ares-package --no-minify dist/app dist/service -o dist', { stdio: 'inherit' });
if (globSync('dist/*.ipk').length !== 1) throw new Error('no package was made');
