// Protected playback, done here instead of in Shaka, which starts from nothing at every channel change. Here the TV's
// Widevine module is set up once, the request for the likely next channels is made ready while nothing else happens
// (Telekom does not see it), and the licence is asked for at the same moment as the channel.
import { box } from './manifest';

const WIDEVINE = 'com.widevine.alpha', SYSTEM = 'edef8ba979d64acea3c827dcd51d21ed';
const READY = 6, LEFT_OPEN = 1500;

export interface Keys {
  /** Makes the request for a stream's licence ready. */
  prepare(pssh: string): void;
  /** A new stream begins. What it needs comes with `need`. `free` is when nothing is left in the video element. */
  begin(turn: number, free: Promise<unknown>): void;
  /** The stream needs this key; asked for once. */
  need(pssh: string): void;
  /** Something went wrong: the next stream gets the module set up anew, as the TV may have reset it, such as in standby. */
  distrust(): void;
  /** Nothing plays any more. */
  end(): void;
}
export interface KeysEvents {
  licence(challenge: ArrayBuffer, turn: number): Promise<ArrayBuffer>;
  /** `drm`: this TV cannot do it. Otherwise what the licence ran into. */
  failed(e: unknown, drm: boolean): void;
}

const text = (b: Uint8Array) => btoa(String.fromCharCode(...Array.from(b)));
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
/** Widevine's data in a piece of media, or null. It is near the beginning: the pictures come after it. */
export function psshIn(data: Uint8Array): string | null {
  const head = data.subarray(0, 65536);
  for (let at = box(head, 'pssh'); at > 0; at = box(head, 'pssh', at)) {
    const start = at - 8, size = new DataView(head.buffer, head.byteOffset + start, 4).getUint32(0);
    const system = Array.from(head.subarray(at + 4, at + 20), (x) => (x < 16 ? '0' : '') + x.toString(16)).join('');
    if (system === SYSTEM && size >= 32 && start + size <= head.length) return text(head.subarray(start, start + size));
  }
  return null;
}

interface Held { session: MediaKeySession; challenge: Promise<ArrayBuffer>; renew: ((challenge: ArrayBuffer) => void) | null }

export function createKeys(video: HTMLVideoElement, events: KeysEvents): Keys {
  // Shaka knows nothing of the protection and would call this an error. It must not hear of it: this listener comes before its own.
  video.addEventListener('encrypted', (e) => e.stopImmediatePropagation());
  const ready = new Map<string, Held>();
  let mine = new Map<string, Held | null>(), turn = 0;

  const setUp = (): Promise<MediaKeys | null> => (!navigator.requestMediaKeySystemAccess ? Promise.resolve(null)
    : navigator.requestMediaKeySystemAccess(WIDEVINE, [{
      initDataTypes: ['cenc'], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.640028"' }], audioCapabilities: [{ contentType: 'audio/mp4; codecs="mp4a.40.2"' }],
    }]).then((access) => access.createMediaKeys()).then(async (keys) => { await video.setMediaKeys(keys); return keys; }).catch(() => null));

  let module = setUp(), worn = false;
  const fail = (e: unknown) => { worn = true; events.failed(e, true); };

  function hold(keys: MediaKeys, pssh: string): Held {
    const session = keys.createSession();
    const held: Held = { session, renew: null, challenge: new Promise((ok, no) => {
      let first = true;
      session.addEventListener('message', (e) => {
        const { message } = e as MediaKeyMessageEvent;
        if (first) { first = false; ok(message); } else if (held.renew) held.renew(message);
      });
      session.generateRequest('cenc', bytes(pssh)).catch(no);
    }) };
    held.challenge.catch(() => undefined);
    return held;
  }
  const close = (held: Held | null) => { if (held) { held.renew = null; held.session.close().catch(() => undefined); } };
  // Closing keeps the module busy just when the next channel needs it, so it waits.
  // One for a key that is in use again stays as long as that is played: closing it would take the key from the picture.
  let leaving: [string, Held][] = [];
  const sweep = () => { leaving = leaving.filter(([pssh, held]) => { if (mine.has(pssh)) return true; close(held); return false; }); };
  function closeLater(old: Map<string, Held | null>): void {
    old.forEach((held, pssh) => { if (held) { held.renew = null; leaving.push([pssh, held]); } });
    if (leaving.length) setTimeout(sweep, LEFT_OPEN);
  }

  async function obtain(pssh: string, own: Map<string, Held | null>, of: number): Promise<void> {
    const current = () => own === mine;
    const keys = await module;
    if (!current()) return;
    if (!keys) return fail(new Error('no Widevine'));
    const held = ready.get(pssh) || hold(keys, pssh);
    ready.delete(pssh);
    own.set(pssh, held);
    const ask = async (challenge: ArrayBuffer) => {
      let licence: ArrayBuffer;
      try { licence = await events.licence(challenge, of); } catch (e) { if (current()) events.failed(e, false); return; }
      if (current()) await held.session.update(licence);
    };
    held.renew = (challenge) => { ask(challenge).catch((e) => { if (current()) fail(e); }); };
    held.session.addEventListener('keystatuseschange', () => {
      const states: string[] = [];
      held.session.keyStatuses.forEach((s) => states.push(s));
      // Other keys in the same licence may be for qualities that are not played.
      if (current() && states.length && states.every((s) => s !== 'usable' && s !== 'status-pending')) fail(new Error('keys are ' + states.join()));
    });
    try { await ask(await held.challenge); } catch (e) { if (current()) fail(e); }
  }

  return {
    prepare(pssh) {
      if (ready.has(pssh) || mine.has(pssh)) return;
      void module.then((keys) => {
        if (!keys || ready.has(pssh) || mine.has(pssh)) return;
        ready.set(pssh, hold(keys, pssh));
        if (ready.size <= READY) return;
        const oldest = ready.keys().next().value!;
        close(ready.get(oldest)!);
        ready.delete(oldest);
      });
    },
    begin(of, free) {
      closeLater(mine);
      mine = new Map();
      turn = of;
      if (!worn) return;
      worn = false;
      ready.clear(); // they belong to the old module
      module = free.catch(() => undefined).then(setUp);
    },
    need(pssh) {
      if (mine.has(pssh)) return;
      mine.set(pssh, null);
      void obtain(pssh, mine, turn);
    },
    distrust() { worn = true; },
    end() { closeLater(mine); mine = new Map(); },
  };
}
