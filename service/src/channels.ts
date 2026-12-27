import * as fs from 'fs';
import { Channel } from '../../shared/api';
import { placeForNew } from '../../shared/order';
import { Log } from './log';
import { Login } from './login';
import { DAY, EngineError } from './util';

interface Listed {
  service_collection_id: string | number; station_id?: string | number; type?: string; title?: string; channel_number?: number; channel_logo?: string;
  is_audio?: boolean; is_adult?: boolean; is_catchup_enabled?: boolean; genres?: { name?: string; localised_name?: string }[] | null;
}
interface Subscriptions {
  channels?: Listed[];
  serviceCollection_service_map?: Record<string, { service_ids?: string[] }>;
  services_map?: Record<string, { media_id?: string }>;
}
/** A channel with the ids that its streams and its guide are asked for by. */
export interface Playable extends Channel { mediaId: string; stationId: string }
/** What the account's owner set, here or in Telekom's own app. */
interface Own { at: number; favourites: string[]; order: string[] }

export interface Channels {
  /** In the account's own order. */
  list(): Promise<Playable[]>;
  /** One channel, without waiting for the account's order and favourites. */
  one(id: string): Promise<Playable>;
  /** A new one goes after the other favourites. */
  setFavourite(id: string, on: boolean): Promise<void>;
  /** Puts a channel before another one, or at the end. */
  move(id: string, before: string | null): Promise<void>;
  forget(): void;
}

const OWN_FRESH = 5 * 60 * 1000, KEPT = 30 * DAY;

/** Sorts by the account's order; channels that it does not name go to the end, by number. */
export function inOrder<T extends { id: string; number: number }>(list: T[], order: string[]): T[] {
  const place = (c: T) => { const i = order.indexOf(c.id); return i < 0 ? order.length : i; };
  return list.map((c) => ({ c, at: place(c) })).sort((x, y) => x.at - y.at || x.c.number - y.c.number).map((x) => x.c);
}

/** `file` keeps the subscription's channels, so that the last one can start before Telekom has answered. */
export function createChannels(login: Login, log: Log, file: string): Channels {
  let cache: { at: number; list: Playable[] } | null = null, asking: Promise<Playable[]> | null = null;
  try { cache = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* first start */ }
  let own: Own | null = null;

  async function subscribed(): Promise<Playable[]> {
    const age = cache ? Date.now() - cache.at : Infinity;
    if (cache && age >= 0 && age < DAY / 2) return cache.list;
    if (!asking) {
      const mine: Promise<Playable[]> = asking = ask(() => asking === mine);
      const over = () => { if (asking === mine) asking = null; };
      mine.then(over, (e: Error) => { over(); log('channels: ' + e.message); });
    }
    return cache && age < KEPT ? cache.list : asking;
  }
  /** Asks Telekom. `current` is false once the account has changed. */
  async function ask(current: () => boolean): Promise<Playable[]> {
    const a = await login.account();
    const d = await login.call<Subscriptions>('/epg/channel/subscriptions', 'EPG', 'SUBSCRIBED_CHANNELS',
      { channelMap_id: a.channelMap_id || '', includeVirtualChannels: 'false' });
    const collections = d.serviceCollection_service_map || {}, services = d.services_map || {};
    const list: Playable[] = [];
    (d.channels || []).forEach((c) => {
      const id = String(c.service_collection_id);
      const media = ((collections[id] || {}).service_ids || []).map((s) => (services[s] || {}).media_id).filter(Boolean)[0];
      if (c.type === 'synthetic' || !media) return;
      list.push({
        id, name: c.title || '', number: c.channel_number || 9999, logo: c.channel_logo || '', radio: !!c.is_audio, adult: !!c.is_adult, catchup: !!c.is_catchup_enabled,
        genres: (c.genres || []).map((g) => g.localised_name || g.name || '').filter(Boolean), favourite: false, mediaId: media, stationId: String(c.station_id),
      });
    });
    log(list.length + ' channels');
    if (current()) {
      cache = { at: Date.now(), list };
      try { fs.writeFileSync(file, JSON.stringify(cache)); } catch (e) { log('channels not kept: ' + (e as Error).message); }
    }
    return list;
  }

  async function fetchOrder(): Promise<string[]> {
    const d = await login.call<{ channel_order?: (string | number)[] }>('/epg/channel/order', 'MY_CHANNELS', 'GET_CHANNEL_ORDER');
    return (d.channel_order || []).map(String);
  }
  async function fetchFavourites(): Promise<string[]> {
    const a = await login.account();
    const d = await login.call<Subscriptions>('/epg/channel/favourite', 'EPG', 'FAVOURITE_CHANNELS', { channelMap_id: a.channelMap_id || '', includeVirtualChannels: 'false' });
    return (d.channels || []).map((c) => String(c.service_collection_id));
  }
  async function personal(): Promise<Own> {
    if (own && Date.now() - own.at < OWN_FRESH) return own;
    const before = own;
    let failed = false;
    // Without them the channels still play.
    const orElse = (kept: string[] | undefined) => (e: Error) => { failed = true; log('own channel lists: ' + e.message); return kept || []; };
    const [favourites, order] = await Promise.all([
      fetchFavourites().catch(orElse(before ? before.favourites : undefined)), fetchOrder().catch(orElse(before ? before.order : undefined))]);
    const now: Own = { at: failed ? 0 : Date.now(), favourites, order };
    // A change made here meanwhile is newer.
    if (own === before) own = now;
    return own || now;
  }
  async function known(id: string): Promise<Playable> {
    const c = (await subscribed()).filter((x) => x.id === id)[0];
    if (!c) throw new EngineError('unknownChannel', 'No such channel: ' + id);
    return c;
  }

  /** Writes to Telekom one after the other: each order is worked out from the one before. */
  let writing: Promise<unknown> = Promise.resolve();
  function next(write: () => Promise<void>): Promise<void> {
    const mine = writing.then(write);
    writing = mine.catch(() => undefined);
    return mine;
  }
  /** Puts a channel elsewhere in the account's order, unless `placeOf` gives undefined. Asked again and allowed to fail: saving an outdated order would undo changes made elsewhere. */
  async function reorder(id: string, placeOf: (order: string[]) => string | null | undefined): Promise<void> {
    const order = await fetchOrder(), mine = inOrder(await subscribed(), order).map((c) => c.id);
    const before = placeOf(mine);
    if (before === undefined) return;
    // Channels outside the subscription keep their places.
    const all = order.concat(mine.filter((x) => order.indexOf(x) < 0)).filter((x) => x !== id);
    const at = before === null ? all.length : all.indexOf(before);
    if (at < 0) throw new EngineError('unknownChannel', 'No such channel: ' + before);
    all.splice(at, 0, id);
    await login.call('/epg/channel/order', 'MY_CHANNELS', 'SET_CHANNEL_ORDER', {}, { channel_order: all.map(Number) });
  }

  return {
    forget() {
      cache = null;
      own = null;
      asking = null;
      try { fs.unlinkSync(file); } catch (e) { /* there was none */ }
    },
    async list() {
      const list = await subscribed(), { favourites, order } = await personal();
      return inOrder(list, order).map((c) => Object.assign({}, c, { favourite: favourites.indexOf(c.id) >= 0 }));
    },
    one: known,
    setFavourite: (id, on) => next(async () => {
      const c = await known(id);
      // Telekom takes the channel's number here, not its id.
      await login.call('/epg/channel/favourite', 'MY_CHANNELS', 'SET_FAVOURITE', {}, on ? { add_keys: [c.number] } : { delete_keys: [c.number] });
      own = null;
      if (!on) return;
      // It is a favourite by now, so trouble with its place is not worth an error.
      try {
        const favourites = await fetchFavourites();
        await reorder(id, (order) => placeForNew(order, favourites, id));
      } catch (e) { log('favourite not put last: ' + (e as Error).message); }
      own = null;
    }),
    move: (id, before) => next(async () => {
      await known(id);
      await reorder(id, () => before);
      own = null;
    }),
  };
}
