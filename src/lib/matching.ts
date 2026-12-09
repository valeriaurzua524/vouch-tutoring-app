// Ranked matches come from GET /api/requests/:id/matches. The server computes
// the deterministic score (server/src/lib/matching.ts); this file only turns
// its breakdown into what the match cards draw.
//
// score = 0.40·course_match + 0.30·availability_overlap + 0.20·tag_overlap
//       + 0.10·normalized_rating − 0.10·load_penalty
import type { HelpRequest, User } from '../types';
import type { ApiMatch } from './api';
import { initialsOf } from './api';
import { COURSES } from '../data/seed';
import { topicLabel } from './format';

export const WEIGHTS = { course: 0.4, availability: 0.3, tags: 0.2, rating: 0.1, load: 0.1 };

export interface MatchResult {
  tutor: User;
  rank: number;
  score: number;
  parts: { course: number; availability: number; tags: number; rating: number; load: number };
  /** The server's sentence for each term, e.g. "Free for 60 of the 120 requested minutes". */
  details: { course: string; availability: string; tags: string; rating: string; load: string };
  coveredHours: number[];
  matchedTags: string[];
  explanation: string;
}

/** `tutor` is the full profile from GET /api/tutors when we have it. */
export function toMatch(m: ApiMatch, tutor: User | undefined, req: HelpRequest): MatchResult {
  const t = m.breakdown.terms;
  const user: User = tutor ?? {
    id: String(m.tutor_id), name: m.name, initials: initialsOf(m.name), role: 'tutor', email: '', major: m.major, color: '#d6e5dc', bio: m.bio,
  };
  const wanted = Array.from({ length: Math.max(1, Math.ceil(req.end - req.start)) }, (_, i) => req.start + i);
  return {
    tutor: user,
    rank: m.rank,
    score: Math.max(0, m.breakdown.score),
    parts: {
      course: t.course_match.value,
      availability: t.availability_overlap.value,
      tags: t.tag_overlap.value,
      rating: t.normalized_tutor_rating.value,
      load: t.current_load_penalty.value,
    },
    details: {
      course: t.course_match.detail,
      availability: t.availability_overlap.detail,
      tags: t.tag_overlap.detail,
      rating: t.normalized_tutor_rating.detail,
      load: t.current_load_penalty.detail,
    },
    coveredHours: wanted.filter(h => user.availability?.includes(`${req.day}-${h}`)),
    matchedTags: req.tags.filter(tag => user.topics?.includes(tag)),
    explanation: sentence(m.breakdown.explanation),
  };
}

/** The server joins its term details with semicolons and names topics by tag; make it read as prose. */
function sentence(raw: string) {
  const tags = new Set(COURSES.flatMap(c => c.topics));
  const s = raw.replace(/\b[a-z]+(?:-[a-z]+)+\b/g, w => (tags.has(w) ? topicLabel(w).toLowerCase() : w));
  const parts = s.replace(/\.$/, '').split('; ');
  if (parts.length < 2) return s;
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}.`;
}
