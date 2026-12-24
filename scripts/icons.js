// Draws the two app icons (a play triangle on magenta).
const zlib = require('zlib'), fs = require('fs'), path = require('path');
function crc(b) { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; }
function chunk(t, d) { const l = Buffer.alloc(4), e = Buffer.alloc(4), td = Buffer.concat([Buffer.from(t), d]); l.writeUInt32BE(d.length); e.writeUInt32BE(crc(td)); return Buffer.concat([l, td, e]); }
function png(n) {
  const h = Buffer.alloc(13); h.writeUInt32BE(n, 0); h.writeUInt32BE(n, 4); h[8] = 8; h[9] = 2;
  const raw = Buffer.alloc(n * (1 + n * 3));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = Math.abs(y / n - 0.5), white = u > 0.34 && u < 0.72 && v < (0.72 - u) * 0.62;
    raw.set(white ? [255, 255, 255] : [226, 0, 116], y * (1 + n * 3) + 1 + x * 3);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const app = path.join(__dirname, '..', 'app');
fs.writeFileSync(path.join(app, 'icon.png'), png(80)); fs.writeFileSync(path.join(app, 'icon-large.png'), png(130));
