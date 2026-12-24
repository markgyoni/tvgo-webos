// The account's devices and its parental lock.
import * as crypto from 'crypto';
import { Device } from '../../shared/api';
import { Login } from './login';
import { Telekom } from './telekom';
import { EngineError } from './util';

interface Listed { id?: string; name?: string; device_type?: string; current_device?: boolean }

export interface AccountPages {
  devices(): Promise<Device[]>;
  removeDevice(id: string): Promise<void>;
  /** Whether the account has a parental lock PIN. Keeping to it is up to each app. */
  hasPin(): Promise<boolean>;
  checkPin(pin: string): Promise<boolean>;
}

export function createAccount(login: Login, telekom: Telekom): AccountPages {
  return {
    async devices() {
      const d = await login.call<{ devices?: Listed[] }>('/setting/devices', 'DEVICE_SETTINGS', 'GET_DEVICES', { filter_enabled: 'false' });
      // Telekom's own boxes do not count against the limit of devices.
      return (d.devices || []).filter((x) => x.id && !/stb/i.test(x.device_type || ''))
        .map((x) => ({ id: x.id!, name: x.name || x.device_type || '?', current: !!x.current_device || x.id === telekom.deviceId() }));
    },
    async removeDevice(id) { await login.call('/setting/devices/' + encodeURIComponent(id), 'DEVICE_SETTINGS', 'REMOVE_DEVICE', {}, undefined, 'DELETE'); },
    async hasPin() { return !!(await login.call<{ parental_control_enabled?: boolean }>('/setting/account/v2', 'SETTINGS', 'ACCOUNT_SETTINGS')).parental_control_enabled; },
    async checkPin(pin) {
      const key = `-----BEGIN PUBLIC KEY-----\n${(await telekom.pinKey()).replace(/(.{64})/g, '$1\n')}\n-----END PUBLIC KEY-----\n`;
      const passcode = crypto.publicEncrypt({ key, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, Buffer.from(pin, 'ascii')).toString('base64');
      try {
        return !!(await login.call<{ status?: boolean }>('/setting/passcode/verify/v2', 'SETTINGS', 'PASSCODE_VERIFY', {}, { passcode })).status;
      } catch (e) {
        if (e instanceof EngineError && [400, 403, 422].indexOf(e.status || 0) >= 0) return false;
        throw e;
      }
    },
  };
}
