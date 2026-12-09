// Shared domain types for the Vouch UI.
// The API returns its own row shapes; src/lib/api.ts maps them onto these so
// the pages stay readable. Ids are the backend's numeric ids as strings.

export type Role = 'student' | 'tutor' | 'admin';
export type Day = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
export type Modality = 'Online' | 'In person' | 'Both';

export interface Course {
  code: string;
  title: string;
  subject: string;
  level: number;
  topics: string[];
}

export interface Coursework {
  course: string;
  grade: string;
  professor: string;
}

/** A topic the student still needs to work on, recorded from a session summary (D7). */
export interface Gap {
  course: string;
  tag: string;
}

export interface User {
  id: string;
  name: string;
  initials: string;
  role: Role;
  email: string;
  major: string;
  color: string;
  bio?: string;
  /** Tutor: completed courses with grade earned (M1). */
  coursework?: Coursework[];
  /** Tutor: declared topic tags from the course taxonomy. */
  topics?: string[];
  modality?: Modality;
  /** Recurring weekly free blocks, keyed "Mon-14" = Monday 2–3 PM (M2). */
  availability?: string[];
  /** Student: courses currently enrolled in. */
  enrolled?: string[];
  /** Topics left over from earlier session summaries. */
  gaps?: Gap[];
}

/**
 * Booking lifecycle as the UI shows it. Server states map as follows:
 *   open       help request with no active booking (waiting for a match)
 *   requested  booking sent, tutor has not answered
 *   accepted   tutor accepted, student still has to confirm the time
 *   scheduled  time confirmed, nobody has attested yet
 *   completed  scheduled and one of the two has attested ("needs confirmation")
 *   attested   both attested; the server state is "completed"
 */
export type BookingStatus = 'open' | 'requested' | 'accepted' | 'scheduled' | 'declined' | 'cancelled' | 'completed' | 'attested';

export interface SessionSummary {
  notes: string;
  /** Topic tags. */
  covered: string[];
  /** Topic tags. */
  gaps: string[];
}

export interface Booking {
  /** Booking id, or "r<request id>" for an open request with no booking. */
  id: string;
  requestId: string;
  studentId: string;
  /** Empty when the request waits in the Learning Center's manual-match queue. */
  tutorId: string;
  course: string;
  topic: string;
  tags: string[];
  day: Day;
  start: number;
  end: number;
  /** ISO instant of the session start; absent for an open request. */
  startAt?: string;
  mode: string;
  notes: string;
  status: BookingStatus;
  studentConfirmed: boolean;
  tutorConfirmed: boolean;
  reviewed: boolean;
  disputed: boolean;
  createdAt: number;
  matchScore?: number;
  /** Advisory summary; stored outside the ledger and never hashed. */
  summary?: SessionSummary;
}

export type LedgerType = 'attestation' | 'review' | 'dispute' | 'resolution';

export interface LedgerEntry {
  seq: number;
  type: LedgerType;
  bookingId: string;
  tutorId: string;
  /** Display fields derived from the stored payload (see api.ts toLedgerEntry). */
  payload: Record<string, string | number | boolean>;
  ts: string;
  prevHash: string;
  hash: string;
}

export interface Dispute {
  id: string;
  bookingId: string;
  filedBy: string;
  target: 'review' | 'session';
  reason: string;
  details: string;
  status: 'open' | 'resolved';
  outcome?: 'upheld' | 'rejected';
  note?: string;
  createdAt: number;
}

export interface HelpRequest {
  /** Set once the request exists on the server. */
  requestId?: string;
  raw: string;
  course: string;
  topic: string;
  tags: string[];
  day: Day;
  start: number;
  end: number;
  mode: 'Either' | 'Online' | 'In person';
  urgency: 'This week' | 'Before an exam' | 'No rush';
  notes: string;
}

export interface VerifyResult {
  ok: boolean;
  checked: number;
  firstBreak?: number;
  reason?: string;
}
