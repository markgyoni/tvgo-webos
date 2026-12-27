// Fails if the build holds anything newer than webOS 6 understands (Chromium 79, Node 8.12).
import { readFileSync } from 'node:fs';
import { parse } from 'acorn';

const read = (f) => readFileSync(new URL('../dist/' + f, import.meta.url), 'utf8');
const problems = [];

for (const [file, ecmaVersion, sourceType] of [['app/app.js', 2019, 'script'], ['app/webOSUserScripts/userScript.js', 2019, 'script'], ['service/service.js', 2018, 'script']]) {
  try { parse(read(file), { ecmaVersion, sourceType }); } catch (e) { problems.push(`${file}: syntax newer than ES${ecmaVersion}: ${e.message}`); }
}

const forbid = (file, text, list) => list.forEach(([what, re]) => { const m = text.match(re); if (m) problems.push(`${file}: ${what}: ${text.slice(Math.max(0, m.index - 40), m.index + 60).replace(/\s+/g, ' ')}`); });

// Shaka checks for features itself, so only our own sources are searched for newer functions.
const { globSync } = await import('node:fs');
const root = new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const sources = (pattern) => globSync(pattern, { cwd: root }).map((f) => [f, readFileSync(root + f, 'utf8')]);
for (const [f, text] of sources('app/src/**/*.{ts,tsx}')) {
  forbid(f, text, [
    ['needs Chromium 80+', /\.(replaceAll|at|findLast|findLastIndex|toSorted|toReversed|hasOwn)\(/], ['needs Chromium 85+', /Promise\.any\(/], ['needs Chromium 98+', /structuredClone\(/],
    ['needs Chromium 92+', /randomUUID\(/], ['needs Chromium 86+', /\.replaceChildren\(/], ['needs Chromium 103+', /AbortSignal\.timeout\(/],
  ]);
}
for (const [f, text] of sources('service/src/**/*.ts')) {
  forbid(f, text, [
    ['needs Node 10+', /\.finally\(|fs\/promises|fs\.promises|from 'node:/], ['needs Node 11+', /\.(flat|flatMap)\(|queueMicrotask\(/],
    ['needs Node 12+', /Object\.fromEntries\(|\.matchAll\(|Promise\.allSettled\(|globalThis|rootCertificates/], ['needs Node 15+', /\.(replaceAll|at)\(/],
    ['turns off TLS checks', /rejectUnauthorized/],
  ]);
  if (/new URL(SearchParams)?\(/.test(text) && !/from 'url'/.test(text)) problems.push(f + ': needs Node 10+: import URL from url');
}
forbid('app/style.css', read('app/style.css'), [
  ['flex gap needs Chromium 84+', /[;{\s](row-|column-)?gap:/], ['inset needs Chromium 87+', /[;{\s]inset(-\w+)*:/], ['aspect-ratio needs Chromium 88+', /aspect-ratio:/],
  ['selector needs Chromium 86+', /:(is|where|has|focus-visible)\b/], ['needs Chromium 105+', /@container|@layer|color-mix\(|oklch\(/], ['needs Chromium 108+', /\d(dvh|svh|lvh)\b/],
]);

if (problems.length) { console.log(problems.join('\n')); process.exit(1); }
console.log('build fits Chromium 79 and Node 8.12');
