import * as fs from 'fs';

export interface Account {
  account_id?: string; account_type?: string; user_id?: string; channelMap_id?: string;
  is_recording_enabled?: boolean; rightsGroup_ids?: unknown; release_slot?: string; sts_slot?: string;
  managed_settings?: Record<string, unknown>;
}
export interface Session { channelId: string; mediaId: string; sessionId: string; live?: boolean }

/** Everything kept between runs, in state.json. The names are the demo's, so its login carries over. */
export interface State {
  consts?: Record<string, string>; config_at?: number; /** A live manifest's address, with {id} for the channel. */ live?: { manifest: string; type: string }; pin_key?: string;
  device_id?: string; session_id?: string; device_uuid?: string;
  tenant?: { login_url: string; refresh_login_url: string }; tenant_at?: number;
  access_token?: string; access_expires?: number; refresh_token?: string; /** When a login on the TV was begun. Kept, because the service stops with the app's page. */ login_begun?: number; sts_slot?: string;
  account?: Account; account_at?: number;
  registered?: string;
  sessions?: Session[];
}

export interface Store { data: State; save(): void }

export function openStore(file: string): Store {
  let data: State = {};
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')) as State; } catch (e) { /* first start */ }
  return {
    data,
    save() {
      // Written aside and renamed: a power cut half-way must not lose the login.
      const next = file + '.new';
      fs.writeFileSync(next, JSON.stringify(data), { mode: 0o600 });
      fs.renameSync(next, file);
    },
  };
}
