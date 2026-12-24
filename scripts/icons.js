// Draws the app icons and the start screen from assets/icon.svg.
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const svg = readFileSync(new URL('../assets/icon.svg', import.meta.url), 'utf8');
const save = (name, source, width) => writeFileSync(new URL('../app/public/' + name, import.meta.url), new Resvg(source, { fitTo: { mode: 'width', value: width } }).render().asPng());
save('icon.png', svg, 80);
save('icon-large.png', svg, 130);
const inner = svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));
save('splash.png', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><rect width="1920" height="1080" fill="#131217"/><g transform="translate(765 345) scale(3)">${inner}</g></svg>`, 1920);
