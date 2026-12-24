// Reminders for programmes that have not begun yet. They are kept on the TV and work while the app is open.
import { createSignal } from 'solid-js';
import type { Programme } from '../../shared/api';
import { remindersNote } from './settings';

export interface Reminder { channel: string; start: number; end: number; title: string }
const EARLY = 60000;

export function parse(saved: string | null, now: number): Reminder[] {
  try { return (JSON.parse(saved || '[]') as Reminder[]).filter((r) => r.channel && r.end > now); } catch (e) { return []; }
}
const [reminders, set] = createSignal(parse(remindersNote.get(), Date.now()));
const save = (list: Reminder[]) => { set(list); remindersNote.set(JSON.stringify(list)); };
const same = (channel: string, start: number) => (r: Reminder) => r.channel === channel && r.start === start;

export const reminded = (channel: string, start: number): boolean => reminders().some(same(channel, start));
export function forget(channel: string, start: number): void { save(reminders().filter((r) => !same(channel, start)(r))); }
export function toggleReminder(channel: string, p: Programme): void {
  if (reminded(channel, p.start)) forget(channel, p.start); else save([...reminders(), { channel, start: p.start, end: p.end, title: p.title }]);
}
/** The first one that begins within a minute, or has begun. */
export const due = (now: number, list = reminders()): Reminder | undefined =>
  list.filter((r) => r.start - EARLY <= now && r.end > now).sort((a, b) => a.start - b.start)[0];
