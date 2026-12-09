// Conversions between the UI's time model and the API's.
//
// UI:  a weekday ("Mon") and whole hours (14 = 2 PM), availability as keys "Mon-14".
// API: day_of_week 0 (Sunday) – 6, minutes after midnight, and booking start_at
//      as an ISO 8601 instant. All campus times are America/Los_Angeles.
import type { Day } from '../types';
import { DAYS } from '../data/seed';

export const CAMPUS_TZ = 'America/Los_Angeles';

export interface Block {
  day_of_week: number;
  start_min: number;
  end_min: number;
}

/** "Mon" → 1, "Sun" → 0. */
export const dowOf = (day: Day) => (DAYS.indexOf(day) + 1) % 7;
/** 1 → "Mon", 0 → "Sun". */
export const dayOf = (dow: number): Day => DAYS[(dow + 6) % 7];

/** Hour keys ("Mon-14") → merged weekly blocks. */
export function keysToBlocks(keys: string[]): Block[] {
  const out: Block[] = [];
  for (const day of DAYS) {
    const hours = keys.filter(k => k.startsWith(`${day}-`)).map(k => Number(k.split('-')[1])).sort((a, b) => a - b);
    let start: number | null = null;
    let prev = -2;
    for (const h of [...hours, -1]) {
      if (start !== null && h !== prev + 1) {
        out.push({ day_of_week: dowOf(day), start_min: start * 60, end_min: (prev + 1) * 60 });
        start = null;
      }
      if (h >= 0 && start === null) start = h;
      prev = h;
    }
  }
  return out;
}

/** Weekly blocks → hour keys. An hour counts when the block covers all of it. */
export function blocksToKeys(blocks: Block[]): string[] {
  const keys = new Set<string>();
  for (const b of blocks) {
    for (let h = Math.ceil(b.start_min / 60); h < Math.floor(b.end_min / 60); h++) keys.add(`${dayOf(b.day_of_week)}-${h}`);
  }
  return [...keys];
}

interface CampusParts { year: number; month: number; date: number; dow: number; hour: number; minute: number }

const WEEKDAY: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const fmt = new Intl.DateTimeFormat('en-US', {
  timeZone: CAMPUS_TZ, weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
});

/** Wall-clock fields of an instant, in campus time. */
export function campusParts(d: Date): CampusParts {
  const p = Object.fromEntries(fmt.formatToParts(d).map(x => [x.type, x.value]));
  return {
    year: Number(p.year), month: Number(p.month), date: Number(p.day), dow: WEEKDAY[p.weekday],
    hour: Number(p.hour) % 24, minute: Number(p.minute),
  };
}

/** Campus-time minus UTC, in minutes, at a given instant (−420 or −480). */
function offsetMin(d: Date): number {
  const p = campusParts(d);
  return Math.round((Date.UTC(p.year, p.month - 1, p.date, p.hour, p.minute) - d.getTime()) / 60000);
}

/** The instant of a campus wall-clock time. */
function campusInstant(year: number, month: number, date: number, hour: number): Date {
  const guess = new Date(Date.UTC(year, month - 1, date, hour));
  const first = new Date(guess.getTime() - offsetMin(guess) * 60000);
  // A second pass settles the hour around a daylight-saving change.
  return new Date(guess.getTime() - offsetMin(first) * 60000);
}

/** Next time this weekday and hour comes round on campus, as an ISO instant. */
export function nextOccurrence(day: Day, hour: number, now = new Date()): string {
  const p = campusParts(now);
  let ahead = (dowOf(day) - p.dow + 7) % 7;
  if (ahead === 0 && hour <= p.hour) ahead = 7;
  return campusInstant(p.year, p.month, p.date + ahead, hour).toISOString();
}

/** Booking start → the UI's day and hour range, in campus time. */
export function slotOf(startAt: string, durationMin: number): { day: Day; start: number; end: number } {
  const p = campusParts(new Date(startAt));
  const start = p.hour + p.minute / 60;
  return { day: dayOf(p.dow), start, end: start + durationMin / 60 };
}

/** "Mon Dec 14" for a booking start, in campus time. */
export function dateLabel(startAt: string): string {
  return new Date(startAt).toLocaleDateString('en-US', { timeZone: CAMPUS_TZ, weekday: 'short', month: 'short', day: 'numeric' });
}
