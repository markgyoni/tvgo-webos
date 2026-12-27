// Shaka's unprotected test stream, kept on disk after the first use so that the tests don't hang on the internet's speed.
import * as fs from 'fs';
import * as http from 'http';
import * as https from 'https';
import * as os from 'os';
import * as path from 'path';

const FROM = 'https://storage.googleapis.com/shaka-demo-assets/angel-one/';
const DIR = path.join(os.homedir(), '.cache', 'tvgo-webos', 'stream');
const files: Record<string, Promise<Buffer>> = {};

function load(name: string): Promise<Buffer> {
  const file = path.join(DIR, name);
  if (fs.existsSync(file)) return Promise.resolve(fs.readFileSync(file));
  return new Promise((ok, no) => {
    https.get(FROM + name, (r) => {
      const parts: Buffer[] = [];
      r.on('data', (c: Buffer) => parts.push(c));
      r.on('error', no);
      r.on('end', () => {
        const data = Buffer.concat(parts);
        if (r.statusCode !== 200 || data.length !== Number(r.headers['content-length'] || data.length)) return no(new Error(name + ': HTTP ' + r.statusCode));
        try { fs.mkdirSync(DIR); } catch (e) { /* already there */ }
        fs.writeFileSync(file, data);
        ok(data);
      });
    }).on('error', no);
  });
}

/** One of its files, whole. */
export const streamFile = (name: string): Promise<Buffer> => files[name] || (files[name] = load(name));

export function sendStream(name: string, req: http.IncomingMessage, res: http.ServerResponse): void {
  if (!/^[\w.-]+$/.test(name)) { res.writeHead(404); res.end(); return; }
  streamFile(name).then((data) => {
    const m = (req.headers.range || '').match(/^bytes=(\d+)-(\d*)$/);
    if (!m) { res.writeHead(200, { 'Content-Length': data.length }); res.end(data); return; }
    const from = Number(m[1]), to = Math.min(m[2] ? Number(m[2]) : Infinity, data.length - 1);
    res.writeHead(206, { 'Content-Length': to - from + 1, 'Content-Range': `bytes ${from}-${to}/${data.length}` });
    res.end(data.slice(from, to + 1));
  }, (e: Error) => { delete files[name]; console.log('test stream: ' + e.message); res.writeHead(502); res.end(); });
}
