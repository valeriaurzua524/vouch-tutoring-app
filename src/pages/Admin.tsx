import { useEffect, useState } from 'react';
import { AlertTriangle, BarChart3, CalendarDays, Check, ClipboardList, DatabaseZap, FlaskConical, Gavel, Inbox, RotateCcw, ShieldCheck, UserCheck, Pencil } from 'lucide-react';
import type { Booking, VerifyResult } from '../types';
import { DAY_NAMES } from '../data/seed';
import { api } from '../lib/api';
import { fmtRange, pct, timeAgo, topicLabel } from '../lib/format';
import { toMatch, type MatchResult } from '../lib/matching';
import { go, useStore } from '../lib/store';
import { LedgerBlock } from '../components/LedgerBlock';
import { Avatar, Empty, PageHead, StatusPill, VerifyBanner, VerifyButton } from '../components/ui';

export function Admin({ tab }: { tab: string }) {
  const { bookings, disputes } = useStore();
  const open = bookings.filter(b => b.status === 'open').length;
  const openDisputes = disputes.filter(d => d.status === 'open').length;
  const tabs: [string, string, number][] = [['admin', 'Audit', 0], ['admin/queue', 'Match queue', open], ['admin/disputes', 'Disputes', openDisputes]];
  const current = tab ? `admin/${tab}` : 'admin';
  return (
    <main className="section page">
      <PageHead kicker="LEARNING RESOURCE CENTER" title="Admin &" em="audit." intro="Match students by hand, resolve disputes, and check that the reputation record hasn’t been touched." />
      <div className="tabs" role="tablist">
        {tabs.map(([to, label, n]) => (
          <button key={to} role="tab" aria-selected={current === to} className={current === to ? 'on' : ''} onClick={() => go(to)}>
            {label}{n > 0 && <span className="count hot">{n}</span>}
          </button>
        ))}
      </div>
      {current === 'admin' && <Audit />}
      {current === 'admin/queue' && <Queue />}
      {current === 'admin/disputes' && <Disputes />}
    </main>
  );
}

function Audit() {
  const { ledger, tampered, bookings, stats, tamper, restoreLedger, toast } = useStore();
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [checking, setChecking] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const reviews = ledger.filter(e => e.type === 'review');
  const [target, setTarget] = useState<number>(reviews[Math.floor(reviews.length / 2)]?.seq ?? 1);

  const requests = stats ? Object.values(stats.requests).reduce((a, b) => a + b, 0) : 0;
  const rate = (r?: { numerator: number; denominator: number; rate: number | null }) => (r?.rate != null ? pct(r.rate) : '—');
  const metrics: [string, string, string][] = [
    ['Requests', String(requests), `${stats?.requests.open ?? 0} open now`],
    ['Acceptance rate', rate(stats?.acceptance), `${stats?.acceptance.numerator ?? 0} of ${stats?.acceptance.denominator ?? 0} answered`],
    ['Completion rate', rate(stats?.completion), `${stats?.completion.numerator ?? 0} of ${stats?.completion.denominator ?? 0} scheduled were attested`],
    ['Ledger entries', String(ledger.length), tampered ? 'an entry was tampered with' : 'append-only'],
  ];

  const runTamper = async (mode: 'blocked' | 'bypass') => {
    setBusy(true);
    const dbError = await tamper(target, mode);
    setBusy(false);
    setResult(null);
    if (dbError === null) return;
    toast(mode === 'blocked'
      ? `The database refused the edit: ${dbError || 'no error returned'}`
      : `Entry #${target} rewritten to 1★ without re-hashing. Now run verify.`);
  };

  return (
    <>
      <div className="stats">{metrics.map(([a, b, c]) => <div className="stat" key={a}><span>{a}</span><strong>{b}</strong><small>{c}</small></div>)}</div>
      <div className="dashgrid">
        <div className="dashmain">
          <section className="panel">
            <div className="panelhead"><h2><ShieldCheck size={18} /> Chain verification</h2><VerifyButton chain={ledger} compact onResult={setResult} onStep={setChecking} /></div>
            <VerifyBanner result={result} onClose={() => setResult(null)} />
            <div className="ledgerlist compact scroll">
              {ledger.slice().reverse().map(e => (
                <LedgerBlock key={e.seq} e={e}
                  state={checking === e.seq ? 'checking' : result && !result.ok && result.firstBreak !== undefined && e.seq >= result.firstBreak ? 'broken' : undefined} />
              ))}
            </div>
          </section>
        </div>
        <aside className="dashside">
          <section className="panel tamper">
            <div className="panelhead"><h2><FlaskConical size={18} /> Tamper demonstration</h2></div>
            <p className="small">Simulates someone with database access secretly changing history. A plain <code>UPDATE</code> is refused by a database trigger. The bypass switches the trigger off for one transaction, the way an attacker past the database rules would, and rewrites the review without touching its hash.</p>
            <label className="field">Target entry
              <select value={target} onChange={e => setTarget(Number(e.target.value))}>
                {reviews.map(e => <option key={e.seq} value={e.seq}>#{e.seq} · {String(e.payload.rating)}★ · {String(e.payload.reviewer)}</option>)}
              </select>
            </label>
            <div className="tamperbtns">
              <button className="outline small danger" disabled={busy || !reviews.length} onClick={() => runTamper('blocked')}><DatabaseZap size={14} /> Plain UPDATE</button>
              <button className="outline small danger" disabled={busy || !reviews.length} onClick={() => runTamper('bypass')}><Pencil size={14} /> Bypass: set 1★</button>
            </div>
            {tampered && (
              <button className="primary small full" disabled={busy} onClick={async () => { if (await restoreLedger()) { setResult(null); toast('Original entry restored.'); } }}><RotateCcw size={14} /> Restore original</button>
            )}
            <small className="demotag">Demo mode only (ALLOW_TAMPER_DEMO)</small>
          </section>
          <section className="panel">
            <div className="panelhead"><h2><BarChart3 size={18} /> Raw counts</h2></div>
            <ul className="rawcounts">
              {(['open', 'requested', 'accepted', 'scheduled', 'completed', 'attested', 'declined', 'cancelled'] as const).map(s => (
                <li key={s}><StatusPill status={s} /><strong>{bookings.filter(b => b.status === s).length}</strong></li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}

function Queue() {
  const { bookings } = useStore();
  const open = bookings.filter(b => b.status === 'open');
  if (!open.length) return <Empty icon={<Inbox size={36} />} title="Queue is empty"><p>Requests where a student asked the Learning Center to pick a tutor show up here.</p></Empty>;
  return <div className="sessionlist">{open.map(b => <QueueItem key={b.id} b={b} />)}</div>;
}

function QueueItem({ b }: { b: Booking }) {
    const { userById, tutors, assignTutor, toast } = useStore();
    const s = userById(b.studentId) ?? { name: `Student #${b.studentId}`, initials: '?', color: '#e9efe6' };
    const [ranked, setRanked] = useState<MatchResult[]>([]);
    const [pick, setPick] = useState('');
    const [busy, setBusy] = useState(false);
    useEffect(() => {
      let live = true;
      api.matches(b.requestId).then(out => {
        if (!live) return;
        const req = { raw: '', course: b.course, topic: b.topic, tags: b.tags, day: b.day, start: b.start, end: b.end, mode: 'Either' as const, urgency: 'This week' as const, notes: '' };
        const list = out.matches.map(m => toMatch(m, tutors.find(t => t.id === String(m.tutor_id)), req));
        setRanked(list);
        setPick(p => p || list[0]?.tutor.id || tutors[0]?.id || '');
      }).catch(() => setPick(p => p || tutors[0]?.id || ''));
      return () => { live = false; };
    }, [b.requestId, b.course, b.topic, b.tags, b.day, b.start, b.end, tutors]);
    const chosen = ranked.find(r => r.tutor.id === pick);
    const assign = async () => {
      if (!pick) return;
      setBusy(true);
      const ok = await assignTutor(b, pick);
      setBusy(false);
      if (ok) toast(`Assigned to ${userById(pick)?.name}. They’ll see it as a new request.`);
    };
    return (
      <article className="sessioncard">
        <div className="sc-top">
          <Avatar user={s} size={48} />
          <div className="sc-info">
            <div className="sc-titlerow"><StatusPill status="open" /><small className="muted">Request #{b.requestId} · {timeAgo(b.createdAt)}</small></div>
            <h3>{b.course} · {b.topic}</h3>
            <div className="sc-meta"><span>{s.name}</span><span className="withicon"><CalendarDays size={14} /> {DAY_NAMES[b.day]}s {fmtRange(b.start, b.end)}</span><span>{b.mode}</span>{b.tags.map(t => <span key={t} className="rs-tag">{topicLabel(t)}</span>)}</div>
          </div>
        </div>
        {b.notes && <p className="sc-notes">“{b.notes}”</p>}
        <div className="assign">
          <label className="field">Assign tutor
            <select value={pick} onChange={e => setPick(e.target.value)}>
              {ranked.map(r => <option key={r.tutor.id} value={r.tutor.id}>{r.tutor.name} · {pct(r.score)} match</option>)}
              {tutors.filter(t => !ranked.some(r => r.tutor.id === t.id)).map(t => <option key={t.id} value={t.id}>{t.name} · no course overlap</option>)}
            </select>
          </label>
          <button className="primary small" disabled={busy || !pick} onClick={assign}><UserCheck size={15} /> Assign</button>
        </div>
        {chosen && <p className="small muted assignwhy">{chosen.explanation}</p>}
        <p className="small muted">Books the next {DAY_NAMES[b.day]} at {fmtRange(Math.floor(b.start), Math.floor(b.start) + 1)}, the start of the student’s window.</p>
      </article>
    );
}

function Disputes() {
  const { disputes, bookings, userById, resolveDispute, toast } = useStore();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  if (!disputes.length) return <Empty icon={<ClipboardList size={36} />} title="No disputes" />;
  return (
    <div className="sessionlist">
      {disputes.map(d => {
        const b = bookings.find(x => x.id === d.bookingId);
        const filer = userById(d.filedBy);
        return (
          <article className={`sessioncard dispute ${d.status}`} key={d.id}>
            <div className="sc-titlerow">
              <span className={`pill ${d.status === 'open' ? 'pill-dispute' : 'pill-attested'}`}>{d.status === 'open' ? <><AlertTriangle size={11} /> Open</> : <><Check size={11} /> Resolved</>}</span>
              <small className="muted">{d.id} · session #{d.bookingId} · {timeAgo(d.createdAt)}</small>
            </div>
            <h3>{d.reason} <small className="muted">· about the {d.target}</small></h3>
            {b && <p className="muted small">{b.course} · {userById(b.studentId)?.name} with {userById(b.tutorId)?.name} · filed by {filer?.name}</p>}
            <p className="sc-notes">“{d.details}”</p>
            {d.status === 'open' ? (
              <div className="assign">
                <label className="field">Note (recorded on the ledger)
                  <input placeholder="e.g. Partial session confirmed; no penalty for tutor" value={notes[d.id] ?? ''} onChange={e => setNotes({ ...notes, [d.id]: e.target.value })} />
                </label>
                {(['upheld', 'rejected'] as const).map(outcome => (
                  <button key={outcome} className={outcome === 'upheld' ? 'primary small' : 'outline small'} disabled={busy === d.id} onClick={async () => {
                    const note = (notes[d.id] ?? '').trim();
                    if (!note) return toast('Write a note first.');
                    setBusy(d.id);
                    const ok = await resolveDispute(d.id, outcome, note);
                    setBusy(null);
                    if (ok) toast(`Dispute ${outcome} and appended to the ledger.${outcome === 'upheld' && d.target === 'review' ? ' The review no longer counts toward the rating.' : ''}`);
                  }}><Gavel size={15} /> {outcome === 'upheld' ? 'Uphold' : 'Reject'}</button>
                ))}
              </div>
            ) : <p className="resolved"><Gavel size={15} /> {d.outcome === 'upheld' ? 'Upheld' : 'Rejected'}: {d.note}</p>}
          </article>
        );
      })}
    </div>
  );
}
