import type { Break } from '../../shared/api';

const REST = 5000;
/** The break that a time is in, unless it is nearly over. */
export const breakAt = (at: number, list: Break[]): Break | undefined => list.find((b) => at >= b.from && at < b.to - REST);
