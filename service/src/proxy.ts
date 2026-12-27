import * as http from 'http';
import { URL } from 'url';
import { Http, UA } from './http';
import { Log } from './log';
import { CORS, send } from './respond';

const PASSED = ['content-type', 'content-length', 'content-range', 'content-encoding', 'date'];

/** /p/<http|https>/<host>/<path>: manifests and segments from the CDN. `start` is what the service's own addresses begin with. */
export function createProxy(net: Http, log: Log, base: string, start = '') {
  return (req: http.IncomingMessage, res: http.ServerResponse): void => {
    const m = (req.url || '').match(/^\/p\/(https?)\/([^/]+)(\/.*)$/);
    if (!m) return send(res, 400, '{}');
    const u = new URL(`${m[1]}://${m[2]}${m[3]}`), lib = net.lib(u);
    const headers: Record<string, string> = { 'User-Agent': UA, Origin: base, Referer: base + '/' };
    if (req.headers.range) headers.Range = req.headers.range;
    let gone = false, upstream: http.ClientRequest | null = null;
    // "close" on the answer, not the request: from Node 16 a request closes as soon as it has been read.
    res.on('close', () => { gone = true; if (upstream) upstream.abort(); });
    const go = (again: boolean) => {
      const up = upstream = lib.get({ hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search, headers, agent: lib.agent }, (r) => {
        const status = r.statusCode || 502;
        if (status >= 400) log(`media HTTP ${status} ${u.hostname}${u.pathname}`);
        const h: http.OutgoingHttpHeaders = Object.assign({ 'Access-Control-Expose-Headers': '*', 'Cache-Control': 'no-store' }, CORS);
        PASSED.forEach((k) => { const v = r.headers[k]; if (v) h[k] = v; });
        if (r.headers.location) {
          const l = new URL(r.headers.location, u);
          h.Location = `${start}/p/${l.protocol.slice(0, -1)}/${l.host}${l.pathname}${l.search}`;
        }
        res.writeHead(status, h);
        // Finished: its connection may already serve another request, so leave it alone.
        r.on('end', () => { upstream = null; });
        r.on('error', (e: Error) => { if (!gone) log(`media: ${u.hostname} ${e.message}`); res.destroy(); });
        r.on('aborted', () => { if (!gone) log(`media: ${u.hostname} cut off`); res.destroy(); });
        r.pipe(res);
      });
      up.setTimeout(20000, () => up.abort());
      up.on('error', (e: NodeJS.ErrnoException) => {
        if (gone) return;
        if (again && !res.headersSent && e.code === 'ECONNRESET') return go(false);
        log(`media: ${u.hostname} ${e.code || e.message}`);
        if (!res.headersSent) send(res, 502, '{}'); else res.destroy();
      });
    };
    go(true);
  };
}
