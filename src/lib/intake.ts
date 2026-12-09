// Free text → structured request fields (task D3).
//
// The server's POST /api/intake does the part tied to the catalog: course,
// topic tags, exam and urgency (a hosted model when configured, keyword rules
// otherwise), plus gaps from earlier sessions. It deliberately leaves out when
// the student is free, so the day, time and format hints below are read
// locally and the student confirms them on the form.
import type { Day, HelpRequest } from '../types';
import { DAYS } from '../data/seed';
import { api } from './api';

const DAY_WORDS: Record<string, Day> = {
  monday: 'Mon', mon: 'Mon', tuesday: 'Tue', tue: 'Tue', tues: 'Tue', wednesday: 'Wed', wed: 'Wed',
  thursday: 'Thu', thu: 'Thu', thurs: 'Thu', friday: 'Fri', fri: 'Fri', saturday: 'Sat', sat: 'Sat', sunday: 'Sun', sun: 'Sun',
};

export interface IntakeResult {
  fields: Partial<HelpRequest>;
  /** Which fields were found, shown as "detected" chips. */
  detected: string[];
  /** Topic tags carried over from earlier session summaries. */
  fromPastSessions: string[];
}

export async function parseRequest(raw: string): Promise<IntakeResult> {
  const text = raw.toLowerCase();
  const detected: string[] = [];
  const fields: Partial<HelpRequest> = { raw };

  const out = await api.intake(raw);
  if (out.course_code) { fields.course = out.course_code; detected.push('course'); }
  const past = out.suggested_tags_from_past_sessions ?? [];
  if (out.tags.length || past.length) { fields.tags = [...new Set([...out.tags, ...past])]; detected.push('topics'); }
  if (out.exam) { fields.urgency = 'Before an exam'; detected.push('urgency'); }
  else if (out.urgency === 'high') { fields.urgency = 'This week'; detected.push('urgency'); }

  // When the student is free: read locally (see note above).
  for (const [word, day] of Object.entries(DAY_WORDS)) {
    if (new RegExp(`\\bfree (on )?${word}\\b|\\b${word} (after|before|at|from|morning|afternoon|evening)\\b`).test(text)) { fields.day = day; detected.push('day'); break; }
  }
  if (!fields.day) {
    for (const [word, day] of Object.entries(DAY_WORDS)) {
      if (new RegExp(`\\b${word}\\b`).test(text)) { fields.day = day; detected.push('day'); break; }
    }
  }
  if (!fields.day && /\btomorrow\b/.test(text)) {
    fields.day = DAYS[(new Date().getDay() + 6 + 1) % 7]; detected.push('day');
  }

  const time = text.match(/\b(\d{1,2})\s?(am|pm)\b/);
  if (time) {
    let h = Number(time[1]) % 12;
    if (time[2] === 'pm') h += 12;
    if (h >= 8 && h <= 20) { fields.start = h; fields.end = h + 1; detected.push('time'); }
  } else if (/\bafternoon\b/.test(text)) { fields.start = 13; fields.end = 16; detected.push('time'); }
  else if (/\bmorning\b/.test(text)) { fields.start = 9; fields.end = 12; detected.push('time'); }
  else if (/\b(evening|tonight)\b/.test(text)) { fields.start = 17; fields.end = 20; detected.push('time'); }

  if (/\b(zoom|online|remote|discord)\b/.test(text)) { fields.mode = 'Online'; detected.push('format'); }
  else if (/\b(in person|in-person|library|campus)\b/.test(text)) { fields.mode = 'In person'; detected.push('format'); }

  const cleaned = raw.trim().replace(/\s+/g, ' ');
  fields.topic = cleaned.length > 70 ? `${cleaned.slice(0, 67)}…` : cleaned;
  return { fields, detected, fromPastSessions: past };
}
