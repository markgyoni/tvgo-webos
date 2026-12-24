// Finds the advertising breaks in a programme that is watched afterwards. Nothing in the stream marks them, and the picture is
// protected, but how large each frame is stands outside the protection. Advertising ends in still pictures (a product, a logo,
// a price), and a still frame takes almost no bytes; films, series and talk hardly have any. So a stretch with many of them,
// minutes long, is a break. Where the programme itself is full of them, as cartoons are, no break is claimed.

import { Break, Breaks as Answer } from '../../shared/api';
import { Http } from './http';
import { Log } from './log';

/** One piece of the stream: when it begins, how long it is (seconds), and how many of its seconds are still. */
export interface Piece { at: number; length: number; still: number }

const STILL = 75; // bytes; a still frame in the smallest quality, whatever the channel

/** The sizes of the frames in a piece, from its first bytes; null if they do not say. */
export function frames(head: Buffer): number[] | null {
  const at = head.indexOf('trun') - 4;
  if (at < 0 || at + 16 > head.length) return null;
  const flags = head.readUInt32BE(at + 8) & 0xffffff, count = head.readUInt32BE(at + 12), sizes: number[] = [];
  if (!(flags & 0x200)) return null;
  const before = flags & 0x100 ? 4 : 0, each = before + 4 + (flags & 0x400 ? 4 : 0) + (flags & 0x800 ? 4 : 0);
  let i = at + 16 + (flags & 1 ? 4 : 0) + (flags & 4 ? 4 : 0);
  for (; sizes.length < count && i + before + 4 <= head.length; i += each) sizes.push(head.readUInt32BE(i + before));
  return sizes.length === count ? sizes : null;
}
export const stillness = (sizes: number[], length: number): number => sizes.filter((s) => s <= STILL).length * length / sizes.length;

// How likely a piece is to be this still, in a programme and in a break: not at all, a few frames, up to half a second, more.
const kind = (p: Piece) => (p.still <= 0 ? 0 : p.still < .15 ? 1 : p.still < .5 ? 2 : 3);
const PROGRAMME = [.972, .012, .009, .007].map(Math.log), BREAK = [.62, .1, .13, .15].map(Math.log);
const BEGINS = Math.log(1 / 300), ENDS = Math.log(1 / 90); // per piece of four seconds
const SHORTEST = 140, APART = 150, LONGEST = 25 * 60, TOO_MUCH = .4;

/** The breaks in pieces that follow each other. The last one may still be going on: `open`. */
export function findBreaks(pieces: Piece[]): (Break & { open: boolean })[] {
  if (!pieces.length) return [];
  // The likeliest way through: at each piece, either in the programme or in a break.
  let programme = 0, inBreak = BEGINS;
  const fromBreak: boolean[] = [], fromProgramme: boolean[] = [];
  pieces.forEach((p, i) => {
    const k = kind(p), end = inBreak + ENDS, begin = programme + BEGINS;
    fromBreak[i] = end > programme;
    fromProgramme[i] = begin > inBreak;
    programme = Math.max(programme, end) + PROGRAMME[k]!;
    inBreak = Math.max(inBreak, begin) + BREAK[k]!;
  });
  let on = inBreak > programme;
  const states: boolean[] = [];
  for (let i = pieces.length - 1; i >= 0; i--) { states[i] = on; on = on ? !fromProgramme[i] : fromBreak[i]!; }
  let found: (Break & { open: boolean })[] = [];
  let quiet = 0, still = 0;
  pieces.forEach((p, i) => {
    if (!states[i]) { quiet++; if (kind(p)) still++; return; }
    if (i && states[i - 1]) found[found.length - 1]!.to = p.at + p.length;
    else found.push({ from: p.at, to: p.at + p.length, open: false });
  });
  if (found.length && states[pieces.length - 1]) found[found.length - 1]!.open = true;
  const sum = found.reduce((n, b) => n + b.to - b.from, 0), all = pieces[pieces.length - 1]!.at + pieces[pieces.length - 1]!.length - pieces[0]!.at;
  if ((all > 1200 && sum > all * TOO_MUCH) || (quiet > 50 && still > quiet * .08)) return [];
  // A few lively spots in a row look like the programme for a while.
  found = found.reduce<typeof found>((list, b) => {
    const last = list[list.length - 1];
    if (last && b.from - last.to < APART) { last.to = b.to; last.open = b.open; } else list.push(b);
    return list;
  }, []);
  return found.filter((b) => (b.open || b.to - b.from >= SHORTEST) && b.to - b.from <= LONGEST);
}

const AT_ONCE = 3, HEAD = 2048, AGAIN = 30000, BEFORE = 75;

interface Scan {
  key: string; programme: { start: number; end: number }; asked: number; root: string; media: string;
  /** Times of the pieces as the address needs them, and in seconds from the programme's start. */
  names: string[]; pieces: { at: number; length: number }[]; still: (number | undefined)[];
  /** Asked for already, or being asked for. */
  taken: boolean[];
  /** The whole programme is in the list. */
  complete: boolean;
}
export interface Breaks {
  /** The breaks found so far, and whether that is all. `from` is where the viewer is: that part is looked at first. */
  find(channel: string, programme: { start: number; end: number }, from: number): Promise<Answer>;
  /** Stops looking; asking again goes on. */
  rest(): void;
}

const attribute = (tag: string, name: string) => (tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1];
/** Adds to a number too large for JavaScript to hold exactly. */
export function plus(big: string, n: number): string {
  const low = Number(big.slice(-12)) + n, high = Number(big.slice(0, -12) || 0) + Math.floor(low / 1e12), rest = String(low % 1e12);
  return high ? high + ('000000000000' + rest).slice(-12) : rest;
}

export function createBreaks(net: Http, log: Log, address: (channel: string, programme: { start: number; end: number }) => Promise<string | null>): Breaks {
  let scan: Scan | null = null, workers = 0, position = 0, resting = true;

  async function list(key: string, channel: string, programme: { start: number; end: number }): Promise<Scan | null> {
    const url = await address(channel, programme), now = Date.now();
    if (!url) return null;
    const r = await net.request('GET', url), xml = r.text();
    const set = (xml.match(/<AdaptationSet[\s\S]*?<\/AdaptationSet>/g) || []).filter((s) => /contentType="video"/.test(s) && s.indexOf('guidelines/trickmode') < 0)[0];
    const template = set && (set.match(/<SegmentTemplate[^>]*>/) || [])[0], media = template && attribute(template, 'media');
    const rates = ((set || '').match(/<Representation[^>]*>/g) || []).map((q) => Number(attribute(q, 'bandwidth'))).sort((a, b) => a - b);
    if (r.status !== 200 || !template || !media || !rates.length || /\$Number/.test(media)) return null;
    const scale = Number(attribute(template, 'timescale') || 1), zero = /type="dynamic"/.test(xml) ? Date.parse(attribute((xml.match(/<MPD[^>]*>/) || [''])[0]!, 'availabilityStartTime') || '') : programme.start;
    const s: Scan = {
      key, programme, asked: now, root: url.split('?')[0]!.replace(/[^/]*$/, ''), media: media.replace(/&amp;/g, '&').replace('$Bandwidth$', String(rates[0])),
      names: [], pieces: [], still: [], taken: [], complete: programme.end <= now,
    };
    let name = '', at = ((zero || programme.start) - programme.start) / 1000;
    (set!.match(/<S\s[^>]*>/g) || []).forEach((tag) => {
      const t = attribute(tag, 't'), d = Number(attribute(tag, 'd'));
      if (t) {
        // A hole: only the end of the numbers is needed for how long it is.
        if (name) at += (Number(t.slice(-12)) - Number(name.slice(-12))) / scale;
        name = t;
      }
      for (let i = 0; i <= Number(attribute(tag, 'r') || 0); i++) {
        s.names.push(name);
        s.pieces.push({ at, length: d / scale });
        name = plus(name, d);
        at += d / scale;
      }
    });
    return s;
  }

  async function work(): Promise<void> {
    workers++;
    try {
      for (;;) {
        const s = scan;
        if (!s || resting) return;
        // From a little before the viewer on, and then what is before that.
        const first = s.pieces.filter((p) => p.at < position - 300).length;
        let i = first;
        while (i < s.names.length && s.taken[i]) i++;
        if (i === s.names.length) { i = 0; while (i < first && s.taken[i]) i++; if (i === first) return; }
        s.taken[i] = true;
        const mine = i;
        let still = 0; // what can't be read says nothing
        try {
          const r = await net.request('GET', s.root + s.media.replace('$Time$', s.names[mine]!), { headers: { Range: `bytes=0-${HEAD - 1}` } });
          const sizes = r.status < 300 ? frames(r.body) : null;
          if (sizes) still = stillness(sizes, s.pieces[mine]!.length);
        } catch (e) { await new Promise((ok) => setTimeout(ok, 1000)); }
        s.still[mine] = still;
      }
    } finally { workers--; }
  }

  return {
    async find(channel, programme, from) {
      const key = channel + '|' + programme.start, now = Date.now();
      position = (from - programme.start) / 1000;
      if (!scan || scan.key !== key || (!scan.complete && now - scan.asked > AGAIN)) {
        const next = await list(key, channel, programme);
        if (!next) { log('breaks: nothing to look at'); return { breaks: [], done: true }; }
        // Still on: what has been looked at stays.
        if (scan && scan.key === key) { const old = scan, known: Record<string, number | undefined> = {}; old.names.forEach((n, i) => { known[n] = old.still[i]; }); next.names.forEach((n, i) => { next.still[i] = known[n]; next.taken[i] = known[n] !== undefined; }); }
        scan = next;
      }
      const s = scan;
      resting = false;
      while (workers < AT_ONCE) { const before = workers; void work(); if (workers === before) break; }
      const all = s.pieces.every((_, i) => s.still[i] !== undefined), found: Break[] = [];
      let run: Piece[] = [];
      const end = (last: boolean) => {
        findBreaks(run).forEach((b) => {
          // One that goes on where the looking ends says nothing yet, but one at the end of the programme lasts until then.
          if (b.open ? last && s.complete : !last || s.complete || run[run.length - 1]!.at - b.to > BEFORE) found.push({ from: programme.start + b.from * 1000, to: programme.start + b.to * 1000 });
        });
        run = [];
      };
      s.pieces.forEach((p, i) => { if (s.still[i] === undefined) end(false); else run.push({ at: p.at, length: p.length, still: s.still[i]! }); });
      end(true);
      return { breaks: found, done: all && s.complete };
    },
    rest() { resting = true; },
  };
}
