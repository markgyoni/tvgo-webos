// The advertising in a recording. What is shown is known by its scene cuts (see `repeats.ts`), so the recording is compared with
// itself and with the hours around it on the same channel. The cuts of an hour are kept on the TV, for the next recording.
import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';
import { Break, Breaks as Answer } from '../../shared/api';
import { Http } from './http';
import { Log } from './log';
import { breaksIn, cuts, frames, HZ, Piece, Repeat, repeats } from './repeats';
import { DAY, HOUR } from './util';

const AT_ONCE = 3, HEAD = 2048, AROUND = 5, KEPT = 7 * DAY, MOST = 30, LAYOUT = 1;

type Span = { start: number; end: number };
interface Listed { at: number; length: number; url: string }
interface Job {
  key: string; channel: string; programme: Span; from: number;
  /** When the recording's first picture was broadcast, in milliseconds since 1970. */
  zero: number;
  /** The cuts of the recording's own hours. */
  own: Record<number, number[]>; mine: number[] | null;
  found: Repeat[][]; looked: Record<number, boolean>; running: boolean; done: boolean;
}
export interface Breaks {
  /** The breaks found so far, and whether that is all. `from` is where the viewer is: that part is looked at first. */
  find(channel: string, programme: Span, from: number): Promise<Answer>;
  /** Stops looking; asking again goes on. */
  rest(): void;
}

const attribute = (tag: string, name: string) => (tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1];
/** Adds to a number too large for JavaScript to hold exactly. */
export function plus(big: string, n: number): string {
  const low = Number(big.slice(-12)) + n, high = Number(big.slice(0, -12) || 0) + Math.floor(low / 1e12), rest = String(low % 1e12);
  return high ? high + ('000000000000' + rest).slice(-12) : rest;
}
const read = promisify(fs.readFile), write = promisify(fs.writeFile), list = promisify(fs.readdir), remove = promisify(fs.unlink);
/** Lets the picture's pieces through between two comparisons. */
const breathe = () => new Promise((ok) => setTimeout(ok, 20));

export function createBreaks(net: Http, log: Log, dir: string, address: (channel: string, programme: Span) => Promise<string | null>): Breaks {
  let job: Job | null = null, resting = true;

  /** The pieces of a stretch of a channel, in the lowest quality; null if its stream is of another kind. */
  async function listed(channel: string, span: Span): Promise<Listed[] | null> {
    const url = await address(channel, span);
    if (!url) return null;
    const r = await net.request('GET', url), xml = r.text();
    const set = (xml.match(/<AdaptationSet[\s\S]*?<\/AdaptationSet>/g) || []).filter((s) => /contentType="video"/.test(s) && s.indexOf('guidelines/trickmode') < 0)[0];
    const template = set && (set.match(/<SegmentTemplate[^>]*>/) || [])[0], media = template && attribute(template, 'media');
    const rates = ((set || '').match(/<Representation[^>]*>/g) || []).map((q) => Number(attribute(q, 'bandwidth'))).sort((a, b) => a - b);
    if (r.status !== 200 || !template || !media || !rates.length || /\$Number/.test(media)) return null;
    const scale = Number(attribute(template, 'timescale') || 1), root = url.split('?')[0]!.replace(/[^/]*$/, '');
    const name = media.replace(/&amp;/g, '&').replace('$Bandwidth$', String(rates[0])), out: Listed[] = [];
    let t = '0';
    (set!.match(/<S\s[^>]*>/g) || []).forEach((tag) => {
      const d = Number(attribute(tag, 'd'));
      t = attribute(tag, 't') || t;
      for (let i = 0; i <= Number(attribute(tag, 'r') || 0); i++) {
        out.push({ at: Number(t) / scale * 1000, length: d / scale * 1000, url: root + name.replace('$Time$', t) });
        t = plus(t, d);
      }
    });
    // Telekom counts from 1970. Without that, hours could not be put side by side.
    return out.length && Math.abs(out[0]!.at - span.start) < DAY ? out : null;
  }

  const wanted = (j: Job) => j === job && !resting;
  const file = (channel: string, hour: number) => path.join(dir, `${channel.replace(/\W/g, '_')}-${new Date(hour).toISOString().slice(0, 13)}.v${LAYOUT}.json`);

  /** The cuts in an hour of a channel; null if they can't be had, or nobody waits for them any more. */
  async function hourOf(j: Job, hour: number): Promise<number[] | null> {
    try { return JSON.parse(await read(file(j.channel, hour), 'utf8')) as number[]; } catch (e) { /* not kept yet */ }
    const whole = hour + HOUR < Date.now() - 60000, todo = await listed(j.channel, { start: hour, end: whole ? hour + HOUR : Date.now() - 60000 });
    if (!todo) return null;
    const pieces: (Piece | null)[] = [];
    let next = 0, missed = 0;
    const work = async () => {
      while (next < todo.length && wanted(j)) {
        const i = next++, p = todo[i]!;
        pieces[i] = null;
        try {
          const r = await net.request('GET', p.url, { headers: { Range: `bytes=0-${HEAD - 1}` } }), sizes = r.status < 300 ? frames(r.body) : null;
          if (sizes) pieces[i] = { at: p.at * HZ / 1000, length: p.length * HZ / 1000, sizes }; else missed++;
        } catch (e) { missed++; await new Promise((ok) => setTimeout(ok, 1000)); }
      }
    };
    const workers: Promise<void>[] = [];
    for (let i = 0; i < AT_ONCE; i++) workers.push(work());
    await Promise.all(workers);
    if (!wanted(j) || missed > todo.length / 5) return null;
    const found = cuts(pieces.filter((p): p is Piece => !!p));
    if (whole) try {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir);
      await write(file(j.channel, hour), JSON.stringify(found));
    } catch (e) { log('cuts not kept: ' + (e as Error).message); }
    return found;
  }

  /** The hours of this channel that are here already, and old ones thrown away. */
  async function kept(channel: string): Promise<number[]> {
    const mine = path.basename(file(channel, 0)).split('-1970')[0] + '-', out: number[] = [];
    let names: string[] = [];
    try { names = await list(dir); } catch (e) { /* none yet */ }
    for (const f of names) {
      const hour = Date.parse((f.match(/-(\d{4}-\d\d-\d\dT\d\d)\.v/) || [])[1] + ':00:00Z');
      if (!(hour > Date.now() - KEPT) || f.indexOf(`.v${LAYOUT}.json`) < 0) await remove(path.join(dir, f)).catch(() => undefined);
      else if (f.indexOf(mine) === 0) out.push(hour);
    }
    return out;
  }

  async function look(j: Job): Promise<void> {
    const { start, end } = j.programme, hours: number[] = [], beside: number[] = [];
    if (!j.zero) {
      const first = await listed(j.channel, j.programme);
      if (!first) { j.done = true; return log('breaks: nothing to look at'); }
      j.zero = first[0]!.at;
    }
    for (let h = Math.floor(start / HOUR) * HOUR; h < end; h += HOUR) hours.push(h);
    // From where the viewer is on, and then what is before that.
    const now = Math.floor(j.from / HOUR) * HOUR, order = hours.filter((h) => h >= now).concat(hours.filter((h) => h < now));
    for (const h of order) if (!j.own[h]) {
      const c = await hourOf(j, h);
      if (!wanted(j)) return;
      j.own[h] = c || [];
    }
    if (!j.mine) j.mine = hours.reduce<number[]>((all, h) => all.concat(j.own[h]!), []).filter((c) => c >= j.zero * HZ / 1000 && c < (j.zero + end - start) * HZ / 1000);
    for (let i = 1; i <= AROUND; i++) beside.push(hours[0]! - i * HOUR, hours[hours.length - 1]! + i * HOUR);
    const extra = (await kept(j.channel)).sort((a, b) => Math.abs(a - start) - Math.abs(b - start)).slice(0, MOST);
    for (const h of hours.concat(extra, beside)) {
      if (j.looked[h] || (!j.own[h] && (h + HOUR > Date.now() - 60000 || h < Date.now() - KEPT))) continue;
      const c = j.own[h] || await hourOf(j, h);
      if (!wanted(j)) return;
      j.looked[h] = true;
      if (c) j.found.push(repeats(j.mine, c));
      await breathe();
      if (!wanted(j)) return;
    }
    j.done = true;
    log(`breaks: ${answer(j).length}, from ${Object.keys(j.looked).length} hours`);
  }

  // Times in the recording count from its first picture.
  const answer = (j: Job): Break[] => breaksIn(j.found).map((b) => ({ from: j.programme.start + b.from * 1000 / HZ - j.zero, to: j.programme.start + b.to * 1000 / HZ - j.zero }));

  return {
    async find(channel, programme, from) {
      const key = channel + '|' + programme.start;
      if (!job || job.key !== key) job = { key, channel, programme, from, zero: 0, own: {}, mine: null, found: [], looked: {}, running: false, done: false };
      const j = job;
      resting = false;
      if (!j.running && !j.done) {
        j.running = true;
        const stopped = () => { j.running = false; };
        look(j).then(stopped, (e: Error) => { log('breaks: ' + e.message); stopped(); });
      }
      return { breaks: answer(j), done: j.done };
    },
    rest() { resting = true; },
  };
}
