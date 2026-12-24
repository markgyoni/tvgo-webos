// When to try again after playback fails or stands still.
import type { Text } from './i18n';

/**
 * final: trying again can't help, such as a channel outside the subscription.
 * network: helps once the connection is back, however long that takes.
 * passing: may help a few times, such as after a changed encryption key.
 */
export type Kind = 'final' | 'network' | 'passing';
export interface Problem { text: Text; code?: string; kind: Kind; needLogin?: boolean }

const NETWORK = [1, 2, 4, 8, 15], PASSING = [1, 3, 8];

/** Seconds until the next try, or null to give up. `failures` counts the earlier ones in a row. */
export function retryDelay(kind: Kind, failures: number): number | null {
  if (kind === 'final') return null;
  if (kind === 'network') return NETWORK[Math.min(failures, NETWORK.length - 1)]!;
  return PASSING[failures] ?? null;
}

/** Looks at the playback position every second and notices when it stops moving. */
export class Watchdog {
  static readonly STUCK = 12000;
  static readonly SLEPT = 15000;
  private position = -1;
  private moved = 0;
  private seen = 0;

  /** Milliseconds that the picture has stood still, at the last check. */
  get still(): number { return this.seen - this.moved; }

  check(now: number, position: number, playing: boolean): 'fine' | 'stuck' | 'slept' {
    const slept = this.seen > 0 && now - this.seen > Watchdog.SLEPT;
    this.seen = now;
    if (!playing || position !== this.position || slept) { this.position = position; this.moved = now; }
    // The TV stopped the app's clock: it was in standby, and the stream has moved on without it.
    if (playing && slept) return 'slept';
    if (now - this.moved <= Watchdog.STUCK) return 'fine';
    this.moved = now;
    return 'stuck';
  }
}
