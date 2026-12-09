// App state, loaded from the Vouch API (server/). Each action calls one or two
// endpoints and then reloads what the signed-in user can see, so the screens
// always show the server's version of the data. See README "Backend wiring".
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Booking, Dispute, HelpRequest, LedgerEntry, Role, User, VerifyResult } from '../types';
import { DEFAULT_DEMO, DEMO_PASSWORD, setCourses } from '../data/seed';
import {
  api, ApiError, getToken, joinDescription, MODALITY_OUT, REQUEST_MODALITY_OUT, requestAsBooking, setToken, setUnauthorizedHandler,
  toBooking, toCourse, toDispute, toLedger, toUser, toVerify,
  type ApiBookingDetail, type ApiStats, type ApiUserCourse,
} from './api';
import { dowOf, keysToBlocks, nextOccurrence } from './time';

const DRAFT_KEY = 'vouch_draft';

interface Data {
  me: User | null;
  /** Every tutor, from the public GET /tutors. */
  tutors: User[];
  /** Other people we know a name for: students on my bookings, or everyone for an admin. */
  people: Record<string, User>;
  bookings: Booking[];
  ledger: LedgerEntry[];
  disputes: Dispute[];
  ratings: Record<string, { avg: number; count: number }>;
  stats: ApiStats | null;
}

const EMPTY: Data = { me: null, tutors: [], people: {}, bookings: [], ledger: [], disputes: [], ratings: {}, stats: null };

interface Store extends Data {
  ready: boolean;
  /** Set when the API could not be reached; the banner in App shows it. */
  offline: string;
  role: Role | null;
  userById: (id: string) => User | undefined;
  draft: HelpRequest | null;
  notice: string;
  toast: (msg: string) => void;
  /** Reloads everything the signed-in user can see. */
  reload: () => Promise<void>;
  /** Throws on a wrong password so the form can show it inline. */
  signIn: (email: string, password: string) => Promise<User>;
  signInDemo: (role: Role, email?: string) => Promise<User | null>;
  signOut: () => void;
  updateUser: (u: User) => Promise<boolean>;
  setDraft: (r: HelpRequest | null) => void;
  /** Saves the request on the server (replacing an earlier open one) and returns its id. */
  submitRequest: (r: HelpRequest) => Promise<string | null>;
  requestSession: (requestId: string, tutorId: string, day: HelpRequest['day'], start: number, hours: number) => Promise<boolean>;
  respond: (id: string, accept: boolean) => Promise<boolean>;
  confirmTime: (id: string) => Promise<boolean>;
  cancel: (b: Booking) => Promise<boolean>;
  confirmSession: (id: string) => Promise<'waiting' | 'attested' | null>;
  submitReview: (id: string, rating: number, comment: string) => Promise<boolean>;
  writeSummary: (id: string, notes: string) => Promise<boolean>;
  fileDispute: (bookingId: string, target: 'review' | 'session', reason: string, details: string) => Promise<boolean>;
  resolveDispute: (id: string, outcome: 'upheld' | 'rejected', note: string) => Promise<boolean>;
  assignTutor: (b: Booking, tutorId: string) => Promise<boolean>;
  verify: () => Promise<VerifyResult | null>;
  /** Demo only: rewrite a ledger entry behind the database's back. */
  tamper: (seq: number, mode: 'blocked' | 'bypass') => Promise<string | null>;
  restoreLedger: () => Promise<boolean>;
  tampered: boolean;
}

const Ctx = createContext<Store | null>(null);

function loadDraft(): HelpRequest | null {
  try { return JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null'); } catch { return null; }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>(EMPTY);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState('');
  const [draft, setDraftState] = useState<HelpRequest | null>(loadDraft);
  const [notice, setNotice] = useState('');
  const [tampered, setTampered] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const dataRef = useRef(data);
  dataRef.current = data;

  const toast = useCallback((msg: string) => {
    setNotice(msg);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(''), 4200);
  }, []);

  const setDraft = useCallback((r: HelpRequest | null) => {
    setDraftState(r);
    try { r ? sessionStorage.setItem(DRAFT_KEY, JSON.stringify(r)) : sessionStorage.removeItem(DRAFT_KEY); } catch { /* storage unavailable */ }
  }, []);

  const fail = useCallback((err: unknown) => {
    const msg = err instanceof Error ? err.message : 'Something went wrong';
    if (err instanceof ApiError && err.status === 0) setOffline(msg);
    toast(msg);
  }, [toast]);

  /** Public data: the catalog and the tutor list. */
  const loadPublic = useCallback(async () => {
    const [courses, tutors] = await Promise.all([api.courses(), api.tutors()]);
    setCourses(courses.map(toCourse));
    const ratings: Data['ratings'] = {};
    for (const t of tutors) if (t.reputation.rating_count > 0 && t.reputation.rating_avg !== null) ratings[String(t.id)] = { avg: t.reputation.rating_avg, count: t.reputation.rating_count };
    return { tutors: tutors.map(t => toUser({ ...t, role: 'tutor' })), ratings };
  }, []);

  const reload = useCallback(async () => {
    try {
      const pub = await loadPublic();
      setOffline('');
      if (!getToken()) {
        setData({ ...EMPTY, ...pub });
        return;
      }
      const [meRaw, avail] = await Promise.all([api.me(), api.availability()]);
      const me = toUser({ ...meRaw, availability: avail.blocks });
      const isAdmin = me.role === 'admin';
      const [rows, requests, disputes, ledgerRows, adminUsers, stats] = await Promise.all([
        api.bookings(), api.requests(), api.disputes(), api.ledger(),
        isAdmin ? api.adminUsers() : Promise.resolve([]), isAdmin ? api.adminStats() : Promise.resolve(null),
      ]);
      // The list leaves out attestations, the review and the summary: fetch them for sessions that have them.
      const details = new Map<number, ApiBookingDetail>();
      await Promise.all(rows.filter(b => b.state === 'scheduled' || b.state === 'completed').map(async b => {
        details.set(b.id, await api.booking(String(b.id)));
      }));

      const people: Record<string, User> = {};
      for (const u of adminUsers) people[String(u.id)] = toUser(u);
      for (const b of rows) {
        people[String(b.student_id)] ??= toUser({ id: b.student_id, name: b.student_name, role: 'student' });
        people[String(b.tutor_id)] ??= toUser({ id: b.tutor_id, name: b.tutor_name, role: 'tutor' });
      }
      for (const r of requests) if (r.student_name) people[String(r.student_id)] ??= toUser({ id: r.student_id, name: r.student_name });
      for (const t of pub.tutors) people[t.id] = t;
      people[me.id] = me;

      const disputed = new Set(disputes.map(d => d.booking_id));
      const bookings = [
        ...requests.filter(r => r.status === 'open').map(requestAsBooking),
        ...rows.map(b => toBooking(b, details.get(b.id), disputed)),
      ].sort((a, b) => b.createdAt - a.createdAt);

      setData({
        ...pub, me, people, bookings, stats,
        disputes: disputes.map(toDispute),
        ledger: toLedger(ledgerRows, id => people[String(id)]?.name),
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return; // handled by the unauthorized handler
      fail(err);
    }
  }, [fail, loadPublic]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setToken(null);
      setData(d => ({ ...EMPTY, tutors: d.tutors, ratings: d.ratings }));
      toast('Your session ended. Please sign in again.');
      go('signin');
    });
    reload().finally(() => setReady(true));
  }, [reload, toast]);

  /** Runs an API call; on success reloads, on failure shows the error. */
  const act = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    try {
      const out = await fn();
      await reload();
      return out;
    } catch (err) {
      fail(err);
      return null;
    }
  }, [fail, reload]);

  const store = useMemo<Store>(() => {
    const userById = (id: string) => data.people[id] ?? data.tutors.find(t => t.id === id) ?? (data.me?.id === id ? data.me : undefined);

    const signIn = async (email: string, password: string) => {
      const { token, user } = await api.login(email, password);
      setToken(token);
      setDraft(null);
      setTampered(false);
      await reload();
      return toUser(user);
    };

    return {
      ...data,
      ready,
      offline,
      role: data.me?.role ?? null,
      userById,
      draft,
      notice,
      toast,
      reload,
      tampered,
      signIn,
      signInDemo: async (role, email) => {
        try { return await signIn(email ?? DEFAULT_DEMO[role].email, DEMO_PASSWORD); } catch (err) { fail(err); return null; }
      },
      signOut: () => {
        setToken(null);
        setDraft(null);
        setData(d => ({ ...EMPTY, tutors: d.tutors, ratings: d.ratings }));
      },
      setDraft,

      updateUser: async u => {
        const me = dataRef.current.me!;
        const wasCourses: ApiUserCourse[] = [
          ...(me.coursework ?? []).map(c => ({ course_code: c.course, kind: 'completed' as const, grade: c.grade || null, professor: c.professor || null })),
          ...(me.enrolled ?? []).map(code => ({ course_code: code, kind: 'enrolled' as const, grade: null, professor: null })),
        ];
        const courses: ApiUserCourse[] = u.role === 'tutor'
          ? [...(u.coursework ?? []).map(c => ({ course_code: c.course, kind: 'completed' as const, grade: c.grade || null, professor: c.professor || null })), ...wasCourses.filter(c => c.kind === 'enrolled')]
          : [...wasCourses.filter(c => c.kind === 'completed'), ...(u.enrolled ?? []).map(code => ({ course_code: code, kind: 'enrolled' as const, grade: null, professor: null }))];
        return (await act(async () => {
          await api.updateMe({ bio: u.bio ?? '', ...(u.modality ? { modality: MODALITY_OUT[u.modality] } : {}), tags: u.topics ?? [] });
          await api.setCourses(courses);
          await api.setAvailability(keysToBlocks(u.availability ?? []));
          return true;
        })) ?? false;
      },

      submitRequest: async r => {
        try {
          // Editing a request replaces the earlier one, so it doesn't linger in the match queue.
          if (r.requestId) await api.cancelRequest(r.requestId).catch(() => undefined);
          const created = await api.createRequest({
            course_code: r.course,
            tags: r.tags,
            windows: [{ day_of_week: dowOf(r.day), start_min: r.start * 60, end_min: r.end * 60 }],
            description: joinDescription(r.topic, r.notes),
            raw_text: r.raw || undefined,
            modality: REQUEST_MODALITY_OUT[r.mode],
          });
          const id = String(created.id);
          setDraft({ ...r, requestId: id });
          await reload();
          return id;
        } catch (err) {
          fail(err);
          return null;
        }
      },

      requestSession: async (requestId, tutorId, day, start, hours) => {
        const booked = await act(() => api.book({
          request_id: Number(requestId), tutor_id: Number(tutorId), start_at: nextOccurrence(day, start), duration_min: hours * 60,
        }));
        if (booked) setDraft(null);
        return booked !== null;
      },

      respond: async (id, accept) => (await act(() => api.transition(id, accept ? 'accept' : 'decline'))) !== null,
      confirmTime: async id => (await act(() => api.transition(id, 'confirm'))) !== null,

      cancel: async b => (await act(async () => {
        if (b.status === 'open') return api.cancelRequest(b.requestId);
        await api.transition(b.id, 'cancel');
        // The student is withdrawing, not choosing another tutor: close the request too.
        if (dataRef.current.me?.id === b.studentId) await api.cancelRequest(b.requestId).catch(() => undefined);
        return true;
      })) !== null,

      confirmSession: async id => {
        const out = await act(() => api.attest(id));
        return out ? (out.waiting_on ? 'waiting' : 'attested') : null;
      },
      submitReview: async (id, rating, comment) => (await act(() => api.review(id, rating, comment))) !== null,
      writeSummary: async (id, notes) => (await act(() => api.summary(id, notes))) !== null,
      fileDispute: async (bookingId, target, reason, details) => (await act(() => api.fileDispute(bookingId, target, `${reason}: ${details}`))) !== null,
      resolveDispute: async (id, outcome, note) => (await act(() => api.resolveDispute(id, outcome, note))) !== null,

      assignTutor: async (b, tutorId) => (await act(() => api.assign({
        request_id: Number(b.requestId), tutor_id: Number(tutorId), start_at: nextOccurrence(b.day, Math.floor(b.start)), duration_min: 60,
      }))) !== null,

      verify: async () => {
        try { return toVerify(await api.verify()); } catch (err) { fail(err); return null; }
      },
      tamper: async (seq, mode) => {
        try {
          const out = await api.tamper(mode === 'bypass' ? { seq, mode, rating: 1, comment: 'Edited: this tutor was terrible.' } : { seq, mode, rating: 1 });
          if (mode === 'bypass') setTampered(true);
          await reload();
          return out.database_error ?? '';
        } catch (err) { fail(err); return null; }
      },
      restoreLedger: async () => {
        const ok = (await act(() => api.restoreTamper())) !== null;
        if (ok) setTampered(false);
        return ok;
      },
    };
  }, [data, ready, offline, draft, notice, tampered, toast, reload, act, fail, setDraft]);

  if (!ready) return <div className="booting"><span className="brandmark">v.</span>Connecting to Vouch…</div>;
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore must be used inside StoreProvider');
  return s;
}

/* ---------- Tiny hash router (#/path/param) ---------- */
export function useRoute(): [string[], (path: string) => void] {
  const read = () => window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [parts, setParts] = useState(read);
  useEffect(() => {
    const on = () => { setParts(read()); window.scrollTo({ top: 0 }); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return [parts, (path: string) => { window.location.hash = `#/${path.replace(/^\//, '')}`; }];
}

export const go = (path: string) => { window.location.hash = `#/${path.replace(/^\//, '')}`; };
