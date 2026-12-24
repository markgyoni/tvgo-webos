import * as fs from 'fs';
import * as http from 'http';
import * as https from 'https';
import * as path from 'path';
import * as tls from 'tls';
import * as zlib from 'zlib';
import { URL } from 'url';
import { EngineError } from './util';

export const CHROME = '141';
export const UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME}.0.0.0 Safari/537.36`;
const TIMEOUT = 20000;

export interface Answer { status: number; headers: http.IncomingHttpHeaders; body: Buffer; text(): string }
export interface RequestOptions { headers?: Record<string, string>; body?: string | Buffer }

export interface Http {
  request(method: string, url: string, options?: RequestOptions): Promise<Answer>;
  /** Module and agent for streaming a URL. */
  lib(url: URL): { get: typeof http.get; agent: http.Agent };
}

/** Default roots plus the intermediate certificates the player's host leaves out. */
function secureAgent(certs: string): https.Agent {
  const ctx = tls.createSecureContext();
  const raw = ctx.context as { addCACert(pem: string): void };
  fs.readdirSync(certs).filter((f) => /\.crt$/.test(f)).forEach((f) => {
    const pems = fs.readFileSync(path.join(certs, f), 'utf8').match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);
    (pems || []).forEach((pem) => raw.addCACert(pem));
  });
  return new https.Agent({ keepAlive: true, maxSockets: 16, secureContext: ctx });
}

export function createHttp(certs: string): Http {
  const secure = secureAgent(certs);
  const plain = new http.Agent({ keepAlive: true, maxSockets: 16 });

  function request(method: string, url: string, options: RequestOptions = {}): Promise<Answer> {
    return new Promise((ok, no) => {
      const u = new URL(url), tlsOn = u.protocol === 'https:';
      const headers: Record<string, string | number> = Object.assign({ 'User-Agent': UA, 'Accept-Encoding': 'gzip' }, options.headers);
      if (options.body != null) headers['Content-Length'] = Buffer.byteLength(options.body);
      const failed = (e: NodeJS.ErrnoException) => no(new EngineError('network', `Network error (${u.hostname}): ${e.code || e.message}`));
      const req = (tlsOn ? https : http).request({
        method, headers, hostname: u.hostname, port: u.port || (tlsOn ? 443 : 80), path: u.pathname + u.search, agent: tlsOn ? secure : plain,
      }, (r) => {
        const parts: Buffer[] = [];
        r.on('data', (c: Buffer) => parts.push(c));
        r.on('error', failed);
        // Node 8 reports a connection cut half-way only through "aborted".
        r.on('aborted', () => failed(new Error('cut off')));
        r.on('end', () => {
          let body = Buffer.concat(parts);
          try { if (r.headers['content-encoding'] === 'gzip' && body.length) body = zlib.gunzipSync(body); } catch (e) { return failed(e as Error); }
          ok({ status: r.statusCode || 0, headers: r.headers, body, text: () => body.toString('utf8') });
        });
      });
      req.setTimeout(TIMEOUT, () => { failed(new Error('timeout')); req.abort(); });
      req.on('error', failed);
      req.end(options.body);
    });
  }

  return {
    request,
    lib: (u) => (u.protocol === 'https:' ? { get: https.get, agent: secure } : { get: http.get, agent: plain }),
  };
}
