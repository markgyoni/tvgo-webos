// Search: Telekom finds titles, and then tells when and where each one is on. For series it leaves out what is still to come,
// so the guide's next hours are looked through as well.
import { Found, Programme } from '../../shared/api';
import { Channels } from './channels';
import { Guide } from './guide';
import { Login } from './login';
import { Log } from './log';

interface Title { id: string; name?: string; entity_type?: string; station_ids?: (string | number)[] }
interface Airing {
  program_id?: string; start_utc?: string; end_utc?: string; name?: string; station_id?: string | number; content_flags?: string[] | null; ratings?: string; catchup_end_utc?: string;
}

const TITLES = 30, AT_ONCE = 8, MOST = 200, HOURS = 12;

/** For comparing: without capitals and accents. */
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function createSearch(login: Login, channels: Channels, guide: Guide, log: Log): (text: string) => Promise<Found[]> {
  const find = async (text: string, type: string, step: string) => {
    const d = await login.call<{ movies?: Title[]; tv_shows?: Title[] }>('/search/items/v2', 'SEARCH', step, { device_type: 'WEB', text_search: text, item_type: type, offset: '0', size: '50' });
    return d.movies && d.movies.length ? d.movies : d.tv_shows || [];
  };
  async function airings(t: Title): Promise<Airing[]> {
    const series = t.entity_type === 'Series';
    const path = `/details/${series ? 'series' : 'program'}/${encodeURIComponent(t.id)}/actions/v2`;
    const d = await login.call<{ actions?: { catchup_schedules?: Airing[]; schedules?: Airing[] } }>(path, series ? 'SERIES_DETAIL' : 'SINGLE_PROGRAM_DETAIL', series ? 'SERIES_WATCH_ACTION' : 'PROGRAM_WATCH_ACTION');
    const a = d.actions || {};
    return (a.schedules || []).concat(a.catchup_schedules || []).map((x) => Object.assign({ name: t.name }, x));
  }

  return async (text) => {
    const now = Date.now(), soon = guide.between(now, now + HOURS * 3600000).catch((e: Error): Record<string, Programme[]> => { log('search in the guide: ' + e.message); return {}; });
    const [mine, movies, shows] = await Promise.all([channels.list(), find(text, 'Movie', 'SEARCH_MOVIE'), find(text, 'TVShow', 'SEARCH_SERIES')]);
    const has = (s: string | number) => mine.some((c) => c.stationId === String(s));
    // Films to rent are not on any channel.
    const on = (list: Title[]) => list.filter((t) => (t.station_ids || []).some(has)).slice(0, TITLES);
    const titles = on(shows).concat(on(movies)), found: Found[] = [], seen: Record<string, boolean> = {};
    const work = async () => {
      for (let t = titles.shift(); t; t = titles.shift()) {
        let list: Airing[] = [];
        try { list = await airings(t); } catch (e) { log('search: ' + (e as Error).message); }
        list.forEach((a) => {
          const c = mine.filter((x) => x.stationId === String(a.station_id))[0], start = Date.parse(a.start_utc || ''), end = Date.parse(a.end_utc || ''), flags = a.content_flags || [];
          if (!c || !start || !end || seen[c.id + start]) return;
          const until = Date.parse(a.catchup_end_utc || ''), catchup = flags.indexOf('ct') >= 0;
          if (end <= now && (!catchup || until < now)) return;
          seen[c.id + start] = true;
          found.push({ channel: c.id, programme: { id: a.program_id || '', start, end, title: a.name || '', catchup, restart: flags.indexOf('rn') < 0, rating: a.ratings } });
        });
      }
    };
    const workers: Promise<void>[] = [];
    for (let i = 0; i < AT_ONCE; i++) workers.push(work());
    await Promise.all(workers);
    const next = await soon, words = plain(text);
    mine.forEach((c) => (next[c.id] || []).forEach((programme) => {
      if (seen[c.id + programme.start] || programme.end <= now || plain(programme.title).indexOf(words) < 0) return;
      seen[c.id + programme.start] = true;
      found.push({ channel: c.id, programme });
    }));
    // On now, then what comes, then what can be watched back, the newest first.
    const kind = (f: Found) => (f.programme.end <= now ? 2 : f.programme.start > now ? 1 : 0);
    return found.sort((x, y) => kind(x) - kind(y) || (kind(x) === 2 ? y.programme.start - x.programme.start : x.programme.start - y.programme.start)).slice(0, MOST);
  };
}
