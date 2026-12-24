// The programme guide, kept on the TV in the 3-hour blocks that Telekom serves it in.
import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';
import { Programme } from '../../shared/api';
import { Channels } from './channels';
import { Log } from './log';
import { Login } from './login';
import { DAY, EngineError, HOUR } from './util';

const BLOCK = 3 * HOUR;
const PAST = 8 * DAY; // older blocks are deleted
const LAYOUT = 1; // in the file names: files of another layout are not read
const IN_MEMORY = 6;
const AT_ONCE = 3; // as many requests as Telekom's own web guide makes

/** Telekom's names; "description" is the title. */
interface Raw {
  program_id?: string; series_id?: string; start_time?: string; end_time?: string; slot_type?: string;
  description?: string; episode_name?: string; full_description?: string; season_number?: number; episode_number?: number;
  genres?: { name?: string }[]; ratings?: string; content_flags?: string[] | null; image?: string; poster_image_url?: string;
}
interface Kept extends Programme { plot?: string }
type Stations = Record<string, Kept[]>;
interface Block { at: number; stations: Stations }

export interface Guide {
  /** The programmes between two times, by channel id. */
  between(from: number, to: number): Promise<Record<string, Programme[]>>;
  plot(channelId: string, start: number): Promise<string>;
}

function slim(p: Raw): Kept {
  const flags = Array.isArray(p.content_flags) ? p.content_flags : [];
  const kept: Kept = {
    id: p.program_id || '', start: Date.parse(p.start_time!), end: Date.parse(p.end_time!), title: p.description || '',
    catchup: flags.indexOf('ct') >= 0, restart: flags.indexOf('rn') < 0,
  };
  if (p.series_id) kept.series = p.series_id;
  if (p.episode_name) kept.episode = p.episode_name;
  if (p.season_number) kept.season = p.season_number;
  if (p.episode_number) kept.number = p.episode_number;
  if (p.ratings) kept.rating = p.ratings;
  const genres = (p.genres || []).map((g) => g.name || '').filter(Boolean), image = p.image || p.poster_image_url, plot = (p.full_description || '').trim();
  if (genres.length) kept.genres = genres;
  if (image) kept.image = image;
  if (plot) kept.plot = plot;
  return kept;
}

/** How long a block is good for: what is over no longer changes, and what is far ahead rarely does. */
export function freshFor(start: number, now: number): number {
  if (start + BLOCK <= now) return Infinity;
  return start < now + 2 * DAY ? HOUR : DAY / 2;
}

const read = promisify(fs.readFile), write = promisify(fs.writeFile), rename = promisify(fs.rename), list = promisify(fs.readdir), remove = promisify(fs.unlink);

export function createGuide(login: Login, channels: Channels, log: Log, dir: string): Guide {
  const memory = new Map<number, Block>(), asked = new Map<number, Promise<Block>>(), queue: (() => void)[] = [];
  let busy = 0, tidied = 0;
  const file = (start: number) => path.join(dir, `${new Date(start).toISOString().slice(0, 13)}.v${LAYOUT}.json`);
  const good = (b: Block | undefined, start: number) => {
    if (!b) return false;
    // Over: good, unless it was fetched long before it began.
    const fresh = freshFor(start, Date.now());
    return fresh === Infinity ? b.at >= start - HOUR : Date.now() - b.at < fresh;
  };
  function remember(start: number, b: Block): Block {
    memory.delete(start);
    memory.set(start, b);
    if (memory.size > IN_MEMORY) memory.delete(memory.keys().next().value!);
    return b;
  }

  async function tidy(): Promise<void> {
    if (Date.now() - tidied < DAY) return;
    tidied = Date.now();
    const oldest = path.basename(file(Date.now() - PAST));
    for (const f of await list(dir)) if (f < oldest || f.indexOf(`.v${LAYOUT}.json`) < 0) await remove(path.join(dir, f));
  }
  async function keep(start: number, b: Block): Promise<void> {
    try {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir);
      await write(file(start) + '.new', JSON.stringify(b));
      await rename(file(start) + '.new', file(start));
      await tidy();
    } catch (e) { log('guide not kept: ' + (e as Error).message); }
  }

  async function download(start: number): Promise<Block> {
    if (busy >= AT_ONCE) await new Promise<void>((ok) => queue.push(ok)); else busy++;
    try {
      const day = new Date(start), a = await login.account();
      const d = await login.call<{ channels?: Record<string, Raw[]> }>('/epg/channel/schedules', 'EPG', 'EPG_SCHEDULES', {
        date: day.toISOString().slice(0, 10), hour_offset: String(day.getUTCHours()), hour_range: '3', filler: 'true', isFullDescriptionRequired: 'true', channelMap_id: a.channelMap_id || '',
      });
      const stations: Stations = {}, all = d.channels || {};
      Object.keys(all).forEach((s) => { stations[s] = all[s]!.filter((p) => p.slot_type === 'schedule' && p.start_time && p.end_time).map(slim); });
      return { at: Date.now(), stations };
    } finally { const next = queue.shift(); if (next) next(); else busy--; }
  }

  async function find(start: number): Promise<Block> {
    let old = memory.get(start);
    if (!old) try { old = JSON.parse(await read(file(start), 'utf8')) as Block; } catch (e) { /* not kept yet */ }
    if (good(old, start)) return remember(start, old!);
    try {
      const b = await download(start);
      void keep(start, b);
      return remember(start, b);
    } catch (e) {
      // Telekom refuses days that it has no guide for.
      if (e instanceof EngineError && e.status === 400) return remember(start, { at: Date.now(), stations: {} });
      if (!old) throw e;
      log('older guide used: ' + (e as Error).message);
      return remember(start, old);
    }
  }
  function block(start: number): Promise<Block> {
    let p = asked.get(start);
    if (!p) {
      const done = () => { asked.delete(start); };
      p = find(start);
      asked.set(start, p);
      p.then(done, done);
    }
    return p;
  }

  return {
    async between(from, to) {
      const starts: number[] = [];
      for (let s = Math.floor(from / BLOCK) * BLOCK; s < to; s += BLOCK) starts.push(s);
      const [mine, blocks] = await Promise.all([channels.list(), Promise.all(starts.map(block))]);
      const out: Record<string, Programme[]> = {};
      mine.forEach((c) => {
        const found: Programme[] = [];
        blocks.forEach((b) => (b.stations[c.stationId] || []).forEach((p) => {
          // One that spans two blocks is in both.
          if (p.end <= from || p.start >= to || found.some((f) => f.start === p.start)) return;
          const { plot, ...rest } = p;
          found.push(rest);
        }));
        if (found.length) out[c.id] = found.sort((x, y) => x.start - y.start);
      });
      return out;
    },
    async plot(channelId, start) {
      const c = (await channels.list()).filter((x) => x.id === channelId)[0];
      if (!c) return '';
      const p = ((await block(Math.floor(start / BLOCK) * BLOCK)).stations[c.stationId] || []).filter((x) => x.start === start)[0];
      return (p && p.plot) || '';
    },
  };
}
