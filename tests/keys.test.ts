import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createKeys } from '../app/src/keys';

// A stand-in for the TV's Widevine module that says what was asked of it.
let done: string[] = [], sessions = 0, refuse = false;
class Session extends EventTarget {
  id = ++sessions;
  keyStatuses = new Map([['k', 'usable']]);
  async generateRequest(_: string, data: Uint8Array) {
    done.push(`request ${this.id} ${String.fromCharCode(...Array.from(data))}`);
    this.dispatchEvent(Object.assign(new Event('message'), { message: `challenge ${this.id}` }));
  }
  async update(licence: string) { done.push(`update ${this.id} ${licence}`); }
  async close() { done.push(`close ${this.id}`); }
}
const video = () => Object.assign(new EventTarget(), { setMediaKeys: async () => { done.push('module'); } }) as unknown as HTMLVideoElement;
const settle = () => vi.advanceTimersByTimeAsync(10);
const later = () => vi.advanceTimersByTimeAsync(2000);
const make = (licence = async (c: unknown, turn: number) => `for ${String(c)} turn ${turn}`) => {
  const failed = vi.fn();
  return { failed, keys: createKeys(video(), { licence: licence as never, failed }) };
};
const A = btoa('A'), B = btoa('B');
beforeEach(() => {
  vi.useFakeTimers();
  done = []; sessions = 0; refuse = false;
  vi.stubGlobal('navigator', { requestMediaKeySystemAccess: async () => { if (refuse) throw new Error('none'); return { createMediaKeys: async () => ({ createSession: () => new Session() }) }; } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test('a request made ready is used, and nothing is asked of Telekom before', async () => {
  const licence = vi.fn(async () => 'licence'), { keys } = make(licence);
  keys.prepare(A);
  await settle();
  expect(done).toEqual(['module', 'request 1 A']);
  expect(licence).not.toHaveBeenCalled();
  keys.begin(7, Promise.resolve());
  keys.need(A);
  keys.need(A);
  await settle();
  expect(licence.mock.calls).toEqual([['challenge 1', 7]]);
  expect(done.slice(2)).toEqual(['update 1 licence']);
});
test('the old channel is closed a little later', async () => {
  const { keys } = make();
  keys.begin(1, Promise.resolve()); keys.need(A); await settle();
  keys.begin(2, Promise.resolve()); keys.need(B); await settle();
  expect(done).not.toContain('close 1');
  await later();
  expect(done).toContain('close 1');
  expect(done).not.toContain('close 2');
});
test('the same key again keeps the picture: nothing with it closes until it is left', async () => {
  const { keys } = make();
  keys.begin(1, Promise.resolve()); keys.need(A); await settle();
  keys.begin(2, Promise.resolve()); keys.need(A); await later();
  expect(done.filter((x) => x.startsWith('close'))).toEqual([]);
  keys.end();
  await later();
  expect(done.filter((x) => x.startsWith('close')).sort()).toEqual(['close 1', 'close 2']);
});
test('a licence that comes too late is not used, and its failure is not told', async () => {
  let answer: (v: string) => void = () => undefined, refusal: (e: Error) => void = () => undefined;
  const { keys, failed } = make((_, turn) => new Promise((ok, no) => { if (turn === 1) answer = ok; else refusal = no; }));
  keys.begin(1, Promise.resolve()); keys.need(A); await settle();
  keys.begin(2, Promise.resolve()); keys.need(B); await settle();
  answer('late');
  keys.end();
  refusal(new Error('late'));
  await later();
  expect(done.some((x) => x.startsWith('update'))).toBe(false);
  expect(failed).not.toHaveBeenCalled();
});
test('after trouble the module is set up anew, once the old picture is gone', async () => {
  const { keys } = make();
  keys.begin(1, Promise.resolve()); keys.need(A); await settle();
  keys.prepare(B);
  await settle();
  keys.distrust();
  let gone: () => void = () => undefined;
  keys.begin(2, new Promise<void>((ok) => { gone = ok; })); keys.need(B); await settle();
  expect(done.filter((x) => x === 'module')).toHaveLength(1);
  gone();
  await settle();
  expect(done.slice(-3)).toEqual(['module', 'request 3 B', 'update 3 for challenge 3 turn 2']);
});
test('without the module it says so, and the next start tries again', async () => {
  refuse = true;
  const { keys, failed } = make();
  keys.begin(1, Promise.resolve()); keys.need(A); await settle();
  expect(failed).toHaveBeenCalledWith(expect.any(Error), true);
  refuse = false;
  keys.begin(2, Promise.resolve()); keys.need(A); await settle();
  expect(done).toContain('update 1 for challenge 1 turn 2');
});
