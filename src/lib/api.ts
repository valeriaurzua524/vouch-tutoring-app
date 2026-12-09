// HTTP client for the Vouch API (server/) and the mapping from its row shapes
// to the UI types in src/types.ts. Every network call in the UI goes through
// here; pages never call fetch themselves.
//
// In development Vite proxies /api to http://localhost:4000 (vite.config.ts).
// Set VITE_API_URL to point the UI at an API somewhere else.
import type { Booking, BookingStatus, Course, Dispute, Gap, LedgerEntry, LedgerType, Modality, Role, User, VerifyResult } from '../types';
import { blocksToKeys, slotOf, dayOf, type Block } from './time';

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';
const TOKEN_KEY = 'vouch_token';

/* ---------------- transport ---------------- */

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

let token: string | null = (() => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } })();
let onUnauthorized: (() => void) | null = null;

export const getToken = () => token;
export function setToken(t: string | null) {
  token = t;
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* storage unavailable */ }
}
/** Called when the API rejects the token (expired, or the account was reset). */
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Can’t reach the Vouch API. Is the server running? (cd server && npm run dev)');
  }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON body, e.g. a proxy error page */ }
  if (!res.ok) {
    if (res.status === 401 && token && !path.startsWith('/auth/')) onUnauthorized?.();
    const err = data?.error;
    const detail = Array.isArray(err?.details) && err.details.length ? ` (${err.details.map((d: any) => d.message).join('; ')})` : '';
    // No JSON error body on a 5xx: the dev proxy couldn't reach the API at all.
    if (!err && res.status >= 500) {
      throw new ApiError(0, 'NETWORK', 'Can’t reach the Vouch API. Is the server running? (cd server && npm run dev)');
    }
    throw new ApiError(res.status, err?.code ?? 'HTTP', `${err?.message ?? `Request failed (${res.status})`}${detail}`, err?.details);
  }
  return data as T;
}
const get = <T>(p: string) => call<T>('GET', p);
const post = <T>(p: string, b: unknown = {}) => call<T>('POST', p, b);
const put = <T>(p: string, b: unknown) => call<T>('PUT', p, b);
const patch = <T>(p: string, b: unknown) => call<T>('PATCH', p, b);

/* ---------------- API row shapes (see server/README.md) ---------------- */

type ApiModality = 'in_person' | 'online' | 'both';
type ApiRequestModality = 'in_person' | 'online' | 'either';

export interface ApiCourse { code: string; subject: string; number: number; title: string; topics: { tag: string }[] }
export interface ApiUserCourse { course_code: string; kind?: 'completed' | 'enrolled'; grade: string | null; professor: string | null }
export interface ApiMe {
  id: number; email: string; role: Role; name: string; major: string; bio: string; modality: ApiModality; tags: string[];
  courses: ApiUserCourse[]; gaps: { course_code: string; tag: string }[];
}
export interface ApiTutor {
  id: number; name: string; major: string; bio: string; modality: ApiModality; tags: string[];
  courses: ApiUserCourse[]; availability: Block[]; reputation: { rating_avg: number | null; rating_count: number };
}
export interface ApiRequest {
  id: number; student_id: number; student_name?: string; course_code: string; professor: string | null; tags: string[];
  windows: Block[]; description: string; raw_text: string | null; modality: ApiRequestModality;
  status: 'open' | 'booked' | 'fulfilled' | 'cancelled'; created_at: string;
}
export interface ApiBooking {
  id: number; request_id: number; student_id: number; tutor_id: number;
  state: 'requested' | 'accepted' | 'scheduled' | 'completed' | 'declined' | 'cancelled';
  start_at: string; duration_min: number; assigned_by: number | null; score_snapshot: { score?: number } | null; created_at: string;
  student_name: string; tutor_name: string; course_code: string; request_tags: string[];
  request_description?: string; request_modality?: ApiRequestModality; tutor_modality?: ApiModality;
}
export interface ApiBookingDetail extends ApiBooking {
  attestations: { user_id: number; attested_at: string }[];
  can_review: boolean;
  review: { seq: number; hash: string; rating: number; comment: string } | null;
  summary: { notes: string; concepts: string[]; gaps: string[]; source: string } | null;
}
export interface ApiLedgerEntry {
  seq: number; entry_type: 'ATTESTATION' | 'REVIEW' | 'DISPUTE_FILED' | 'DISPUTE_RESOLVED';
  booking_id: number; payload: Record<string, any>; created_at: string; prev_hash: string; hash: string;
}
export interface ApiDispute {
  id: number; booking_id: number; filed_by: number; target: 'review' | 'session'; reason: string;
  status: 'open' | 'resolved'; outcome: 'upheld' | 'rejected' | null; resolution_note: string | null; filed_at: string;
}
export interface ApiVerify {
  valid: boolean; total_entries: number; verified_entries: number; broken_at_seq: number | null; reason: string | null; detail: string | null;
}
export interface ApiTerm { value: number; weight: number; contribution: number; detail: string }
export interface ApiMatch {
  rank: number; tutor_id: number; name: string; major: string; bio: string; modality: ApiModality;
  rating_avg: number | null; rating_count: number;
  breakdown: {
    score: number; same_professor: boolean; explanation: string;
    terms: Record<'course_match' | 'availability_overlap' | 'tag_overlap' | 'normalized_tutor_rating' | 'current_load_penalty', ApiTerm>;
  };
}
export interface ApiIntake {
  course_code: string | null; tags: string[]; exam: string | null; deadline_day: number | null; urgency: 'high' | 'normal';
  source: 'llm' | 'rules'; suggested_tags_from_past_sessions: string[];
}
export interface ApiStats {
  users: Record<string, number>; requests: Record<string, number>; bookings: Record<string, number>;
  ledger_entries: Record<string, number>; open_disputes: number;
  acceptance: { numerator: number; denominator: number; rate: number | null };
  completion: { numerator: number; denominator: number; rate: number | null };
}
export interface ApiAdminUser { id: number; email: string; role: Role; name: string; major: string; modality: ApiModality }

/* ---------------- endpoints ---------------- */

export const api = {
  login: (email: string, password: string) => post<{ token: string; user: ApiMe }>('/auth/login', { email, password }),
  me: () => get<ApiMe>('/me'),
  updateMe: (body: Partial<{ name: string; major: string; bio: string; modality: ApiModality; tags: string[] }>) => patch<ApiMe>('/me', body),
  setCourses: (courses: ApiUserCourse[]) => put<ApiMe>('/me/courses', { courses }),
  availability: () => get<{ blocks: Block[] }>('/me/availability'),
  setAvailability: (blocks: Block[]) => put<{ blocks: Block[] }>('/me/availability', { blocks }),
  courses: () => get<ApiCourse[]>('/courses'),
  tutors: () => get<ApiTutor[]>('/tutors'),

  intake: (text: string) => post<ApiIntake>('/intake', { text }),
  createRequest: (body: { course_code: string; tags: string[]; windows: Block[]; description: string; raw_text?: string; modality: ApiRequestModality }) =>
    post<ApiRequest>('/requests', body),
  requests: () => get<ApiRequest[]>('/requests'),
  matches: (requestId: string) => get<{ request_id: number; total_eligible: number; matches: ApiMatch[] }>(`/requests/${requestId}/matches?limit=20`),
  cancelRequest: (requestId: string) => post<ApiRequest>(`/requests/${requestId}/cancel`),

  book: (body: { request_id: number; tutor_id: number; start_at: string; duration_min: number }) => post<ApiBooking>('/bookings', body),
  bookings: () => get<ApiBooking[]>('/bookings'),
  booking: (id: string) => get<ApiBookingDetail>(`/bookings/${id}`),
  transition: (id: string, action: 'accept' | 'decline' | 'confirm' | 'cancel') => post<ApiBooking>(`/bookings/${id}/${action}`),
  attest: (id: string) => post<{ state: string; waiting_on: 'student' | 'tutor' | null }>(`/bookings/${id}/attest`),
  review: (id: string, rating: number, comment: string) => post<ApiLedgerEntry>(`/bookings/${id}/review`, { rating, comment }),
  summary: (id: string, notes: string) => post<{ concepts: string[]; gaps: string[] }>(`/bookings/${id}/summary`, { notes }),

  ledger: () => get<ApiLedgerEntry[]>('/ledger'),
  verify: () => get<ApiVerify>('/ledger/verify'),
  disputes: () => get<ApiDispute[]>('/disputes'),
  fileDispute: (bookingId: string, target: 'review' | 'session', reason: string) =>
    post<ApiDispute>('/disputes', { booking_id: Number(bookingId), target, reason }),
  resolveDispute: (id: string, outcome: 'upheld' | 'rejected', note: string) => post<ApiDispute>(`/disputes/${id}/resolve`, { outcome, note }),

  adminUsers: () => get<ApiAdminUser[]>('/admin/users'),
  adminStats: () => get<ApiStats>('/admin/stats'),
  assign: (body: { request_id: number; tutor_id: number; start_at: string; duration_min: number }) => post<ApiBooking>('/admin/assign', body),
  tamper: (body: { seq: number; mode: 'blocked' | 'bypass'; rating?: number; comment?: string }) =>
    post<{ mode: string; changed: boolean; database_error?: string | null }>('/admin/tamper', body),
  restoreTamper: () => post<{ restored_seqs: number[] }>('/admin/tamper/restore'),
};

/* ---------------- mapping to UI types ---------------- */

const PALETTE = ['#dfe9f5', '#f3e3d3', '#d6e5dc', '#e7ddf3', '#f5e6c8', '#f3d9d9', '#d9eef0', '#e6e8d2'];

export const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase() || '?';

const MODALITY_IN: Record<ApiModality, Modality> = { in_person: 'In person', online: 'Online', both: 'Both' };
export const MODALITY_OUT: Record<Modality, ApiModality> = { 'In person': 'in_person', Online: 'online', Both: 'both' };
export const REQUEST_MODALITY_OUT: Record<'Either' | 'Online' | 'In person', ApiRequestModality> = { Either: 'either', Online: 'online', 'In person': 'in_person' };

/** Builds a UI user from whatever the API returned about someone. */
export function toUser(p: {
  id: number; name: string; role?: Role; email?: string; major?: string; bio?: string; modality?: ApiModality; tags?: string[];
  courses?: ApiUserCourse[]; availability?: Block[]; gaps?: { course_code: string; tag: string }[];
}): User {
  const courses = p.courses ?? [];
  return {
    id: String(p.id),
    name: p.name,
    initials: initialsOf(p.name),
    role: p.role ?? 'student',
    email: p.email ?? '',
    major: p.major ?? '',
    color: PALETTE[p.id % PALETTE.length],
    bio: p.bio ?? '',
    modality: p.modality ? MODALITY_IN[p.modality] : undefined,
    topics: p.tags ?? [],
    coursework: courses.filter(c => c.kind !== 'enrolled').map(c => ({ course: c.course_code, grade: c.grade ?? '', professor: c.professor ?? '' })),
    enrolled: courses.filter(c => c.kind === 'enrolled').map(c => c.course_code),
    availability: p.availability ? blocksToKeys(p.availability) : undefined,
    gaps: p.gaps?.map((g): Gap => ({ course: g.course_code, tag: g.tag })),
  };
}

export const toCourse = (c: ApiCourse): Course => ({
  code: c.code, title: c.title, subject: c.subject, level: Math.floor(c.number / 1000), topics: c.topics.map(t => t.tag),
});

/** The request's description holds the short topic line, then any notes. */
export function splitDescription(description: string | undefined): { topic: string; notes: string } {
  const [topic = '', ...rest] = (description ?? '').split('\n');
  return { topic: topic.trim(), notes: rest.join('\n').trim() };
}
export const joinDescription = (topic: string, notes: string) => (notes.trim() ? `${topic.trim()}\n${notes.trim()}` : topic.trim());

const modeLabel = (request?: ApiRequestModality, tutor?: ApiModality) => {
  if (request === 'online' || tutor === 'online') return 'Online';
  if (request === 'in_person' || tutor === 'in_person') return 'In person';
  return 'Online or in person';
};

function statusOf(b: ApiBooking, detail?: ApiBookingDetail): BookingStatus {
  if (b.state === 'completed') return 'attested';
  if (b.state === 'scheduled') return detail?.attestations.length ? 'completed' : 'scheduled';
  return b.state;
}

export function toBooking(b: ApiBooking, detail: ApiBookingDetail | undefined, disputedIds: Set<number>): Booking {
  const attested = (uid: number) => b.state === 'completed' || !!detail?.attestations.some(a => a.user_id === uid);
  const { topic, notes } = splitDescription(b.request_description);
  return {
    id: String(b.id),
    requestId: String(b.request_id),
    studentId: String(b.student_id),
    tutorId: String(b.tutor_id),
    course: b.course_code,
    topic: topic || 'Help session',
    tags: b.request_tags ?? [],
    ...slotOf(b.start_at, b.duration_min),
    startAt: b.start_at,
    mode: modeLabel(b.request_modality, b.tutor_modality),
    notes,
    status: statusOf(b, detail),
    studentConfirmed: attested(b.student_id),
    tutorConfirmed: attested(b.tutor_id),
    reviewed: !!detail?.review,
    disputed: disputedIds.has(b.id),
    createdAt: Date.parse(b.created_at),
    matchScore: b.score_snapshot?.score,
    summary: detail?.summary ? { notes: detail.summary.notes, covered: detail.summary.concepts, gaps: detail.summary.gaps } : undefined,
  };
}

/** An open help request (no active booking) shown alongside bookings. */
export function requestAsBooking(r: ApiRequest): Booking {
  const w = r.windows[0] ?? { day_of_week: 4, start_min: 15 * 60, end_min: 17 * 60 };
  const { topic, notes } = splitDescription(r.description);
  return {
    id: `r${r.id}`,
    requestId: String(r.id),
    studentId: String(r.student_id),
    tutorId: '',
    course: r.course_code,
    topic: topic || 'Help request',
    tags: r.tags ?? [],
    day: dayOf(w.day_of_week),
    start: w.start_min / 60,
    end: w.end_min / 60,
    mode: modeLabel(r.modality),
    notes,
    status: 'open',
    studentConfirmed: false,
    tutorConfirmed: false,
    reviewed: false,
    disputed: false,
    createdAt: Date.parse(r.created_at),
  };
}

export function toDispute(d: ApiDispute): Dispute {
  const [reason, ...rest] = d.reason.split(': ');
  return {
    id: String(d.id),
    bookingId: String(d.booking_id),
    filedBy: String(d.filed_by),
    target: d.target,
    reason: rest.length ? reason : 'Problem reported',
    details: rest.length ? rest.join(': ') : d.reason,
    status: d.status,
    outcome: d.outcome ?? undefined,
    note: d.resolution_note ?? undefined,
    createdAt: Date.parse(d.filed_at),
  };
}

const TYPE: Record<ApiLedgerEntry['entry_type'], LedgerType> = {
  ATTESTATION: 'attestation', REVIEW: 'review', DISPUTE_FILED: 'dispute', DISPUTE_RESOLVED: 'resolution',
};

/**
 * Ledger rows → UI entries. Attestation and review payloads name the tutor;
 * dispute entries do not, so they borrow it from the booking's other entries.
 * `nameOf` turns a user id into a display name when we know it.
 */
export function toLedger(rows: ApiLedgerEntry[], nameOf: (id: number) => string | undefined): LedgerEntry[] {
  const parties = new Map<number, { tutor: number; student: number }>();
  for (const r of rows) {
    if (r.payload.tutor_id) parties.set(r.booking_id, { tutor: Number(r.payload.tutor_id), student: Number(r.payload.student_id ?? r.payload.reviewer_id) });
  }
  const retracted = new Set(rows.filter(r => r.entry_type === 'DISPUTE_RESOLVED' && r.payload.target === 'review' && r.payload.outcome === 'upheld').map(r => r.booking_id));
  const shortName = (id: number) => {
    const n = nameOf(id);
    if (!n) return 'Verified student';
    const [first, last] = n.split(' ');
    return last ? `${first} ${last[0]}.` : first;
  };

  return rows.map(r => {
    const p = r.payload;
    const who = parties.get(r.booking_id);
    let payload: LedgerEntry['payload'];
    switch (r.entry_type) {
      case 'ATTESTATION':
        payload = { course: p.course_code, durationMin: p.duration_min };
        break;
      case 'REVIEW':
        payload = { course: p.course_code, rating: p.rating, comment: p.comment ?? '', reviewer: shortName(Number(p.reviewer_id)), retracted: retracted.has(r.booking_id) };
        break;
      case 'DISPUTE_FILED': {
        const [reason, ...rest] = String(p.reason ?? '').split(': ');
        payload = { reason: rest.length ? reason : 'Problem reported', target: p.target, filedBy: who && Number(p.filed_by) === who.tutor ? 'tutor' : 'student' };
        break;
      }
      default:
        payload = { outcome: `${p.outcome === 'upheld' ? 'Upheld' : 'Rejected'}: ${p.note ?? ''}`, target: p.target };
    }
    return {
      seq: r.seq,
      type: TYPE[r.entry_type],
      bookingId: String(r.booking_id),
      tutorId: who ? String(who.tutor) : '',
      payload,
      ts: r.created_at,
      prevHash: r.prev_hash,
      hash: r.hash,
    };
  });
}

export const toVerify = (v: ApiVerify): VerifyResult => ({
  ok: v.valid,
  checked: v.verified_entries,
  firstBreak: v.broken_at_seq ?? undefined,
  reason: v.detail ?? v.reason ?? undefined,
});
