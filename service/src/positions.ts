// How far finished programmes were watched. Telekom keeps this on the account, for all of its apps.
import { Position } from '../../shared/api';
import { Channels, Playable } from './channels';
import { Login } from './login';
import { DAY, EngineError, iso } from './util';

/** Telekom's names. `id` is "<station>_<start>_<end>". */
interface Bookmark {
  id: string; bookmark_type?: string; program_id?: string; subject_id?: string; time_seconds?: number | string; runtime_seconds?: number | string;
  title?: string; name?: string; image?: string; thumbnail?: string; [key: string]: unknown;
}
export interface SavedPosition { channel: string; programme: string; start: number; end: number; seconds: number; runtime: number }

export interface Positions {
  list(): Promise<Position[]>;
  save(p: SavedPosition): Promise<void>;
  forget(id: string): Promise<void>;
}

const ARCHIVE = 7 * DAY;

export function createPositions(login: Login, channels: Channels): Positions {
  const fetch = async () => (await login.call<{ bookmarks?: Bookmark[] }>('/details/bookmarks/v3', 'START_UP', 'BOOKMARK_ALL', { type: '' })).bookmarks || [];

  function shown(b: Bookmark, mine: Playable[]): Position | null {
    // Films on demand have ids of another form.
    const parts = String(b.id).split('_'), start = Date.parse(parts[1] || ''), end = Date.parse(parts[2] || '');
    const channel = mine.filter((c) => c.stationId === parts[0])[0];
    if (parts.length !== 3 || !channel || !start || !end || end < Date.now() - ARCHIVE) return null;
    return {
      id: b.id, channel: channel.id, start, end, title: b.title || b.name || '', image: b.thumbnail || b.image || '', programme: b.program_id || '',
      seconds: Number(b.time_seconds) || 0, runtime: Number(b.runtime_seconds) || (end - start) / 1000,
    };
  }

  return {
    async list() {
      const [all, mine] = await Promise.all([fetch(), channels.list()]);
      return all.map((b) => shown(b, mine)).filter((p): p is Position => !!p);
    },
    async save(p) {
      const c = (await channels.list()).filter((x) => x.id === p.channel)[0];
      if (!c) throw new EngineError('unknownChannel', 'Unknown channel');
      const runtime = Math.floor(p.runtime);
      await login.call('/details/bookmarks/CATCHUP/v3', 'PLAYER', 'SET_BOOKMARK', {}, {
        id: [c.stationId, iso(p.start), iso(p.end)].join('_'), program_id: p.programme, media_id: c.mediaId, start_time: iso(p.start), end_time: iso(p.end), station_id: c.stationId,
        // Telekom refuses a position past the end.
        time_seconds: Math.round(Math.min(p.seconds, runtime) * 1000) / 1000, runtime_seconds: runtime,
      }, 'PUT');
    },
    async forget(id) {
      const b = (await fetch()).filter((x) => x.id === id)[0];
      if (!b) return;
      await login.call('/delete/bookmarks/v2', 'START_UP', 'DELETE_BOOKMARKS', {}, {
        bookmarks: [{ id: b.id, runtime_seconds: b.runtime_seconds, program_id: b.program_id, bookmark_type: b.bookmark_type, subject_id: b.subject_id }],
      });
    },
  };
}
