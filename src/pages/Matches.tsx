import { useEffect, useState } from 'react';
import { CalendarDays, ChevronRight, Info, Loader2, Pencil, SearchX, ShieldCheck, Sparkles, Star, Users } from 'lucide-react';
import type { Day, User } from '../types';
import { DAY_NAMES, DAYS } from '../data/seed';
import { api } from '../lib/api';
import { toMatch, WEIGHTS, type MatchResult } from '../lib/matching';
import { fmtHour, fmtRange, pct, topicLabel } from '../lib/format';
import { go, useStore } from '../lib/store';
import { AvailabilityGrid } from '../components/AvailabilityGrid';
import { Avatar, Empty, Modal, PageHead } from '../components/ui';

export function Matches() {
  const { draft, tutors, submitRequest } = useStore();
  const [booking, setBooking] = useState<MatchResult | null>(null);
  const [why, setWhy] = useState(false);
  const [results, setResults] = useState<MatchResult[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!draft) return;
    let live = true;
    (async () => {
      setError('');
      try {
        // A draft without a server id (e.g. started from a tutor profile) is saved first.
        const id = draft.requestId ?? (await submitRequest(draft));
        if (!id) { if (live) setError('Your request couldn’t be saved. Go back and try again.'); return; }
        const out = await api.matches(id);
        if (live) setResults(out.matches.map(m => toMatch(m, tutors.find(t => t.id === String(m.tutor_id)), draft)));
      } catch (err) {
        if (live) setError(err instanceof Error ? err.message : 'Couldn’t load matches.');
      }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.requestId]);

  if (!draft) {
    return (
      <main className="section page narrow">
        <Empty icon={<SearchX size={38} />} title="Tell us what you need first">
          <p>Matches are ranked against a specific request.</p>
          <button className="primary" onClick={() => go('request')}>Start a request</button>
        </Empty>
      </main>
    );
  }

  return (
    <main className="section page">
      <PageHead kicker="YOUR STUDY CREW AWAITS" title="Your best" em="matches." intro="Ranked by a transparent score. Open any breakdown to see exactly why someone is where they are." />

      <div className="requestsummary">
        <div className="rs-main">
          <span className="rs-course">{draft.course}</span>
          <strong>{draft.topic}</strong>
          <div className="rs-meta">
            <span><CalendarDays size={14} /> {DAY_NAMES[draft.day]} {fmtRange(draft.start, draft.end)}</span>
            <span>{draft.mode}</span>
            <span>{draft.urgency}</span>
            {draft.tags.map(t => <span key={t} className="rs-tag">{topicLabel(t)}</span>)}
          </div>
        </div>
        <button className="outline small" onClick={() => go('request')}><Pencil size={14} /> Edit request</button>
      </div>

      <div className="resultshead">
        <strong>{results ? `${results.length} tutor${results.length === 1 ? '' : 's'} ranked` : 'Ranking tutors…'}</strong>
        <button className="textlink" onClick={() => setWhy(!why)}><Info size={15} /> How is this scored?</button>
      </div>
      {why && (
        <div className="scoreexplainer">
          <p><strong>Score = </strong>
            <span className="w c1">40% course match</span> + <span className="w c2">30% availability overlap</span> + <span className="w c3">20% topic overlap</span> + <span className="w c4">10% rating</span> − <span className="w c5">10% current load</span>
          </p>
          <p className="muted small">Course match is 100% for the same course, 60% for a nearby course in the same subject. Availability is how much of your window the tutor is free for. Rating is the verified average mapped onto 0–1 (tutors with no reviews get the midpoint). The load penalty spreads requests so a few popular tutors don’t get swamped. The server computes every number here; no AI is involved in the rank.</p>
        </div>
      )}

      {error ? (
        <Empty icon={<SearchX size={38} />} title="Couldn’t load matches">
          <p>{error}</p>
          <button className="primary" onClick={() => go('request')}>Back to request</button>
        </Empty>
      ) : !results ? (
        <div className="loadingrow" role="status"><Loader2 size={18} className="spin" /> Scoring every eligible tutor…</div>
      ) : results.length === 0 ? (
        <Empty icon={<Users size={38} />} title="No tutors cover this course yet">
          <p>Your request is saved, so the Learning Center can see it and match you by hand.</p>
          <button className="primary" onClick={() => go('sessions')}>See my requests</button>
        </Empty>
      ) : (
        <ol className="matchlist">
          {results.map(m => <MatchCard key={m.tutor.id} m={m} rank={m.rank} onBook={() => setBooking(m)} />)}
        </ol>
      )}

      {booking && <BookModal m={booking} onClose={() => setBooking(null)} />}
    </main>
  );
}

function MatchCard({ m, rank, onBook }: { m: MatchResult; rank: number; onBook: () => void }) {
  const { ratings } = useStore();
  const [open, setOpen] = useState(rank === 1);
  const t = m.tutor;
  const r = ratings[t.id];
  const bars: [string, number, number, string, string][] = [
    ['Course match', m.parts.course, WEIGHTS.course, 'c1', m.details.course],
    ['Availability overlap', m.parts.availability, WEIGHTS.availability, 'c2', m.details.availability],
    ['Topic overlap', m.parts.tags, WEIGHTS.tags, 'c3', m.details.tags],
    ['Rating', m.parts.rating, WEIGHTS.rating, 'c4', m.details.rating],
  ];
  return (
    <li className={`matchcard ${rank === 1 ? 'top' : ''}`}>
      <div className="mc-rank">{rank}</div>
      <div className="mc-main">
        <div className="mc-head">
          <Avatar user={t} size={56} />
          <div className="mc-id">
            <h3>{t.name} {rank === 1 && <span className="bestpill">Best match</span>}</h3>
            <p className="major">{t.major} · {t.modality === 'Both' ? 'Online or in person' : t.modality}</p>
            <div className="rating"><Star size={14} fill="currentColor" /><strong>{r ? r.avg.toFixed(1) : 'New'}</strong><span>· {r?.count ?? 0} verified reviews</span><span className="chainok"><ShieldCheck size={13} /> on ledger</span></div>
          </div>
          <div className="mc-score" aria-label={`Match score ${pct(m.score)}`}>
            <svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5" className="track" /><circle cx="18" cy="18" r="15.5" className="fill" strokeDasharray={`${m.score * 97.4} 97.4`} /></svg>
            <span>{Math.round(m.score * 100)}<small>%</small></span>
          </div>
        </div>
        <p className="explanation"><Sparkles size={14} /> {m.explanation}</p>
        {open && (
          <div className="breakdown">
            {bars.map(([label, v, w, c, detail]) => (
              <div className="bd-row" key={label} title={detail}>
                <span className="bd-label">{label}</span>
                <span className="bd-bar"><span className={c} style={{ width: pct(v) }} /></span>
                <span className="bd-val">{pct(v)} × {w.toFixed(2)} = <strong>+{(v * w * 100).toFixed(0)}</strong></span>
              </div>
            ))}
            <div className="bd-row" title={m.details.load}>
              <span className="bd-label">Current load</span>
              <span className="bd-bar"><span className="c5" style={{ width: pct(m.parts.load) }} /></span>
              <span className="bd-val">{pct(m.parts.load)} × 0.10 = <strong className="neg">−{(m.parts.load * WEIGHTS.load * 100).toFixed(0)}</strong></span>
            </div>
          </div>
        )}
        <div className="mc-foot">
          <div className="tags">{m.matchedTags.map(x => <span key={x}>{topicLabel(x)}</span>)}{t.coursework?.slice(0, 2).map(c => <span key={c.course} className="muted">{c.course} · {c.grade}</span>)}</div>
          <div className="mc-actions">
            <button className="textlink" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'} breakdown</button>
            <button className="outline small" onClick={() => go(`tutor/${t.id}`)}>Profile</button>
            <button className="primary small" onClick={onBook}>Request session <ChevronRight size={15} /></button>
          </div>
        </div>
      </div>
    </li>
  );
}

function BookModal({ m, onClose }: { m: MatchResult; onClose: () => void }) {
  const { draft, me, requestSession, toast } = useStore();
  const [busy, setBusy] = useState(false);
  const t: User = m.tutor;
  const free = new Set(t.availability);
  const tutorDays = DAYS.filter(d => [...free].some(k => k.startsWith(d + '-')));
  const firstCovered = m.coveredHours[0];
  const [day, setDay] = useState<Day>(firstCovered !== undefined ? draft!.day : tutorDays[0] ?? draft!.day);
  const hoursFor = (d: Day) => [...free].filter(k => k.startsWith(d + '-')).map(k => Number(k.split('-')[1])).sort((a, b) => a - b);
  const [start, setStart] = useState<number | undefined>(firstCovered ?? hoursFor(day)[0]);
  const [len, setLen] = useState(1);
  const canTwo = start !== undefined && free.has(`${day}-${start + 1}`);

  const send = async () => {
    if (!draft?.requestId || start === undefined) return;
    setBusy(true);
    const ok = await requestSession(draft.requestId, t.id, day, start, canTwo ? len : 1);
    setBusy(false);
    if (!ok) return;
    toast(`Request sent to ${t.name.split(' ')[0]}! You’ll see it in My sessions.`);
    onClose();
    go('sessions');
  };

  return (
    <Modal title={`Request a session with ${t.name}`} onClose={onClose} wide>
      <div className="bookhead">
        <Avatar user={t} size={52} />
        <div><div className="kicker">REQUEST A SESSION</div><h2>{t.name}</h2><p className="muted">{draft!.course} · {draft!.topic}</p></div>
      </div>
      <div className="bookgrid">
        <div>
          <p className="small muted gridlegend"><span className="lg on" /> {t.name.split(' ')[0]} is free <span className="lg both" /> you’re both free <span className="lg win" /> your requested window</p>
          <AvailabilityGrid value={t.availability ?? []} compare={me?.availability} highlight={{ day: draft!.day, start: draft!.start, end: draft!.end }} />
        </div>
        <div className="bookform">
          <label>Day
            <select value={day} onChange={e => { const d = e.target.value as Day; setDay(d); setStart(hoursFor(d)[0]); }}>
              {tutorDays.map(d => <option key={d} value={d}>{DAY_NAMES[d]}</option>)}
            </select>
          </label>
          <label>Start time
            <select value={start ?? ''} onChange={e => setStart(Number(e.target.value))}>
              {hoursFor(day).map(h => <option key={h} value={h}>{fmtHour(h)}</option>)}
            </select>
          </label>
          <label>Length
            <div className="segmented">
              <button type="button" className={len === 1 || !canTwo ? 'on' : ''} onClick={() => setLen(1)}>1 hour</button>
              <button type="button" className={len === 2 && canTwo ? 'on' : ''} disabled={!canTwo} onClick={() => setLen(2)}>2 hours</button>
            </div>
          </label>
          {draft!.notes && <p className="small muted">Your note goes with the request: “{draft!.notes}”</p>}
          {start === undefined ? (
            <p className="fielderror">{t.name.split(' ')[0]} hasn’t listed any free hours yet.</p>
          ) : (
            <div className="booksummary">
              <CalendarDays size={16} /> {DAY_NAMES[day]}, {fmtRange(start, start + (canTwo ? len : 1))} · next one coming up
            </div>
          )}
          <button className="primary full" onClick={send} disabled={busy || start === undefined}>{busy ? 'Sending…' : <>Send request <ChevronRight size={17} /></>}</button>
          <small className="disclaimer">{t.name.split(' ')[0]} can accept or decline. Nothing is charged in this prototype.</small>
        </div>
      </div>
    </Modal>
  );
}
