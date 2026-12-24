// Advertising is what comes again: the same spots, trailers and "Reklám" signs are shown many times a day, films are not.
// The picture is protected, but how large each frame is stands outside the protection, and a scene cut is a large frame.
// So the times between cuts are a fingerprint of what is shown, exact to a frame.

/** Times are counted in 25ths of a second since 1970. */
export const HZ = 25;
/** One piece of the stream: when it begins, how long it is, and the sizes of its frames. */
export interface Piece { at: number; length: number; sizes: number[] }
/** A stretch that is also shown at another time, `by` later. */
export interface Repeat { from: number; to: number; by: number }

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

const AROUND = 12, ALONE = 4, LARGER = .9, LEAST = 7;
/** When the picture changes at once, in order. */
export function cuts(pieces: Piece[]): number[] {
  // Key frames come at fixed places in a piece and are always large: they say nothing.
  const counts: Record<number, number> = {};
  pieces.forEach((p) => { counts[p.sizes.length] = (counts[p.sizes.length] || 0) + 1; });
  const usual = Number(Object.keys(counts).sort((a, b) => counts[Number(b)]! - counts[Number(a)]!)[0] || 0);
  const mean: number[] = [];
  for (let i = 0; i < usual; i++) mean.push(0);
  pieces.forEach((p) => { if (p.sizes.length === usual) p.sizes.forEach((s, i) => { mean[i]! += Math.log(Math.max(1, s)) / counts[usual]!; }); });
  const middle = mean.slice().sort((a, b) => a - b)[usual >> 1] || 0;
  const y: number[] = [], when: number[] = [];
  pieces.forEach((p) => p.sizes.forEach((_, i) => {
    // The odd piece out is short, and begins like the others.
    let k = i;
    if (i < usual && mean[i]! - middle > 1) k = i + 1 < p.sizes.length ? i + 1 : i - 1;
    y.push(Math.log(Math.max(1, p.sizes[k] || 1)) - (k >= 0 && k < usual ? mean[k]! - middle : 0));
    when.push(Math.round(p.at + i * p.length / p.sizes.length));
  }));
  const out: number[] = [];
  for (let i = AROUND; i < y.length - AROUND; i++) {
    const v = y[i]!;
    if (v < LEAST) continue;
    let top = true;
    for (let k = 1; top && k <= ALONE; k++) top = y[i - k]! < v && y[i + k]! <= v;
    if (top && v - y.slice(i - AROUND, i + AROUND + 1).sort((a, b) => a - b)[AROUND]! > LARGER) out.push(when[i]!);
  }
  return out;
}

const LONGEST = 300, FAN = 5, COMMON = 60, WINDOW = 250, APART = 750, TOO_MANY = 1500;
/** Pairs of times between cuts, also when a cut or a few are left out. */
function pairs(c: number[], use: (key: number, at: number) => void): void {
  for (let i = 0; i < c.length; i++) for (let a = i + 1; a <= i + FAN && a < c.length; a++) {
    const first = c[a]! - c[i]!;
    if (first > LONGEST) break;
    for (let b = a + 1; b <= a + 2 && b < c.length; b++) {
      const second = c[b]! - c[a]!;
      if (second > LONGEST) break;
      use(first * (LONGEST + 1) + second, c[i]!);
    }
  }
}
function lower(c: number[], v: number): number {
  let a = 0, b = c.length;
  while (a < b) { const m = (a + b) >> 1; if (c[m]! < v) a = m + 1; else b = m; }
  return a;
}
const has = (c: number[], t: number) => { const i = lower(c, t - 1); return i < c.length && c[i]! <= t + 1; };

/** What of `mine` is also in `other`, at another time. Both are cuts, in order. */
export function repeats(mine: number[], other: number[]): Repeat[] {
  if (!mine.length || !other.length) return [];
  const known = new Map<number, number[]>(), votes = new Map<string, number>(), at = new Map<number, number[]>(), out: Repeat[] = [];
  pairs(other, (key, t) => { const l = known.get(key); if (l) l.push(t); else known.set(key, [t]); });
  pairs(mine, (key, t) => {
    const l = known.get(key);
    if (l && l.length < COMMON) l.forEach((o) => {
      if (Math.abs(o - t) < APART) return;
      const k = Math.floor(t / WINDOW) + '|' + (o - t);
      votes.set(k, (votes.get(k) || 0) + 1);
    });
  });
  votes.forEach((n, k) => {
    if (n < 3) return;
    const [w, by] = k.split('|').map(Number) as [number, number], l = at.get(by);
    if (l) l.push(w * WINDOW); else at.set(by, [w * WINDOW]);
  });
  // Cartoons cut all the time, and so seem to repeat everywhere: that would take long and tell nothing.
  if (at.size > TOO_MANY) return [];
  at.forEach((windows, by) => {
    let done = 0;
    windows.sort((a, b) => a - b).forEach((w) => {
      if (w + WINDOW <= done) return;
      // Around it: cuts that both have, and those that only one has.
      const from = w - 6 * WINDOW, to = w + 14 * WINDOW, seen: [number, boolean][] = [];
      for (let i = lower(mine, from); i < mine.length && mine[i]! < to; i++) seen.push([mine[i]!, has(other, mine[i]! + by)]);
      for (let i = lower(other, from + by); i < other.length && other[i]! - by < to; i++) if (!has(mine, other[i]! - by)) seen.push([other[i]! - by, false]);
      seen.sort((a, b) => a[0] - b[0]);
      let sum = 0, start = 0, best = 0, a = 0, b = 0;
      seen.forEach(([t, both]) => {
        if (sum <= 0) { sum = 0; start = t; }
        sum += both ? 1 : -1.2;
        if (sum > best) { best = sum; a = start; b = t; }
      });
      if (best < 5 || b - a < 100) return;
      done = b;
      out.push({ from: a, to: b + 1, by });
    });
  });
  return out;
}

const s = (seconds: number) => seconds * HZ;
/** The breaks: minutes full of what is repeated. `all` has the repeats found in each stretch looked at. */
export function breaksIn(all: Repeat[][]): { from: number; to: number }[] {
  const spots: Repeat[] = [];
  all.forEach((list) => {
    // Longer than any spot: the programme itself is shown again, and its short pieces near by are no spots either.
    const again = list.filter((r) => r.to - r.from > s(130));
    list.forEach((r) => {
      if (r.to - r.from > s(130) || again.some((g) => r.from < g.to + s(600) && r.to > g.from - s(600) && Math.abs(r.by - g.by) < s(1200))) return;
      spots.push(r);
    });
  });
  const parts: { from: number; to: number }[] = [];
  spots.sort((a, b) => a.from - b.from).forEach((r) => {
    const last = parts[parts.length - 1];
    if (last && r.from <= last.to + s(3)) last.to = Math.max(last.to, r.to); else parts.push({ from: r.from, to: r.to });
  });
  const groups: { from: number; to: number }[][] = [];
  parts.forEach((p) => {
    const g = groups[groups.length - 1];
    if (g && p.from - g[g.length - 1]!.to <= s(75)) g.push(p); else groups.push([p]);
  });
  const length = (p: { from: number; to: number }) => p.to - p.from;
  // One at the edge with much unknown before the rest may be a title song: the programme must not be cut into.
  const loose = (edge: { from: number; to: number }, gap: number) => gap > s(15) && length(edge) < 1.5 * gap;
  return groups.map((g) => {
    while (g.length > 1 && loose(g[0]!, g[1]!.from - g[0]!.to)) g.shift();
    while (g.length > 1 && loose(g[g.length - 1]!, g[g.length - 1]!.from - g[g.length - 2]!.to)) g.pop();
    const b = { from: g[0]!.from, to: g[g.length - 1]!.to };
    return { ...b, known: g.reduce((n, p) => n + length(p), 0) / length(b) };
  }).filter((b) => length(b) >= s(b.known >= .65 ? 90 : 180) && b.known >= .5).map(({ from, to }) => ({ from, to }));
}
