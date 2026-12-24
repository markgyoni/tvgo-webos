import { Channel } from '../../shared/api';
import { Log } from './log';
import { Login } from './login';
import { DAY } from './util';

interface Subscriptions {
  channels?: { service_collection_id: string | number; type?: string; title?: string; channel_number?: number; channel_logo?: string; is_audio?: boolean; is_adult?: boolean }[];
  serviceCollection_service_map?: Record<string, { service_ids?: string[] }>;
  services_map?: Record<string, { media_id?: string }>;
}
/** A channel with the media id that its streams are asked for by. */
export interface Playable extends Channel { mediaId: string }

export interface Channels { list(): Promise<Playable[]>; forget(): void }

export function createChannels(login: Login, log: Log): Channels {
  let cache: { at: number; list: Playable[] } | null = null;
  return {
    forget() { cache = null; },
    async list() {
      if (cache && Date.now() - cache.at < DAY / 2) return cache.list;
      const a = await login.account();
      const d = await login.call<Subscriptions>('/epg/channel/subscriptions', 'EPG', 'SUBSCRIBED_CHANNELS',
        { channelMap_id: a.channelMap_id || '', includeVirtualChannels: 'false' });
      const collections = d.serviceCollection_service_map || {}, services = d.services_map || {};
      const list: Playable[] = [];
      (d.channels || []).forEach((c) => {
        const id = String(c.service_collection_id);
        const media = ((collections[id] || {}).service_ids || []).map((s) => (services[s] || {}).media_id).filter(Boolean)[0];
        if (c.type === 'synthetic' || !media) return;
        list.push({ id, name: c.title || '', number: c.channel_number || 9999, logo: c.channel_logo || '', radio: !!c.is_audio, adult: !!c.is_adult, mediaId: media });
      });
      list.sort((x, y) => x.number - y.number);
      log(list.length + ' channels');
      cache = { at: Date.now(), list };
      return list;
    },
  };
}
