// Prints what CHANGELOG.md says about a version, for its release: node scripts/notes.js v0.1.0
// Fails when the tag is not the version in package.json, or the changelog says nothing about it.
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const version = (process.argv[2] || '').replace(/^v/, ''), { version: own } = JSON.parse(read('package.json'));
const fail = (why) => { console.error(why); process.exit(1); };
if (!/^\d+\.\d+\.\d+$/.test(version)) fail(`not a version that a TV takes: ${version}`);
if (version !== own) fail(`the tag says ${version}, package.json ${own}`);
const part = read('CHANGELOG.md').split(/^## /m).find((p) => p.split(/\s/)[0] === version);
const notes = part ? part.slice(part.indexOf('\n')).trim() : '';
if (!notes) fail(`CHANGELOG.md says nothing about ${version}`);
console.log(notes);
