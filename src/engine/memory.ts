/**
 * How long a topic stays with you. Every review says whether its gap was right: a clear pass after a week means the
 * next week could have been longer, a weak score means it was too long. From that comes a factor on the gaps of the
 * review ladder for each topic, made of what all your reviews, those of the subject and those of the topic show; with
 * little behind it, it stays close to 1. Pure; only from your own results.
 */
import { daysBetween } from '../domain/dates';
import { reviewConfig, type ReviewConfig } from '../domain/defaults';
import type { ISODate, PlannerState, SubjectCode } from '../domain/types';

export interface Practiced {
  practices: { date: ISODate; pct: number | null; questions: number }[];
}
/** A practice that counted as a review: the gap the ladder had planned and the one there really was. */
interface Review {
  planned: number;
  gap: number;
  pct: number | null;
  questions: number;
  date: ISODate;
}

const STANDARD = reviewConfig({});

/** The step a topic has reached on the ladder of gaps (see review.ts) and the reviews that took it there. */
export function climb({ practices }: Practiced, cfg: ReviewConfig = STANDARD): { step: number; reviews: Review[] } {
  const iv = cfg.intervals;
  const L = iv.length - 1;
  const skip = Math.min(100, cfg.keepMark + 10);
  const reviews: Review[] = [];
  let step = 0;
  let counted: ISODate | null = null;
  for (const p of practices) {
    if (counted === null) {
      // the first practice puts the topic on the ladder (next review after the first gap, or the second after a strong start)
      step = p.pct != null && p.pct >= skip ? Math.min(1, L) : 0;
      counted = p.date;
      continue;
    }
    const gap = daysBetween(counted, p.date);
    const missed = p.pct != null && p.pct < cfg.keepMark;
    // too early to count as a review: the score is kept, the step is not
    if (!missed && gap * 2 < iv[step]) continue;
    reviews.push({ planned: iv[step], gap, pct: p.pct, questions: p.questions, date: p.date });
    if (missed) step = cfg.afterMiss === 'restart' ? 0 : Math.max(0, step - 1);
    else step = Math.min(step + (p.pct != null && p.pct >= skip ? 2 : 1) + (gap >= 2 * iv[step] ? 1 : 0), L);
    counted = p.date;
  }
  return { step, reviews };
}

/** The gaps change by no more than this: a review at the new gap still counts as one, neither early nor late. */
export const HOLD_MIN = 0.6;
export const HOLD_MAX = 1.6;
/** Reviewed questions from which all reviews, a subject and a topic count about half with their own result. */
const PRIOR = { all: 150, subject: 120, topic: 60 };
/** A review counts half after this many days. */
const HALF_LIFE = 90;
/** Points a score has to be off for the full effect; one review says no more than about twice or half the gap. */
const SPAN = 30;
const LIMIT = Math.log(2);
/** Reviewed questions from which a topic's own factor is named. */
export const HOLD_NAMED = 30;

export interface Hold {
  /** Factor on the gaps: 1.2 = reviews come 20 % later. */
  by: number;
  /** Reviewed questions behind it. */
  questions: number;
}

/** What one review says about its gap, as a logarithm: 0 = it was right. */
function verdict(r: Review, keep: number): number {
  // a little over the mark is what a review at the right time brings
  const off = Math.max(-1, Math.min(1, (r.pct! - (keep + 7)) / SPAN)) * LIMIT;
  const late = Math.log(r.gap / r.planned);
  // passed later than planned: it would have held longer still; missed earlier than planned: it fades quicker still
  const total = off >= 0 ? off + Math.max(0, late) : off + Math.min(0, late);
  return Math.max(-LIMIT, Math.min(LIMIT, total));
}

/** The factor of every topic with a review behind it; `all` is what your reviews show as a whole. Own gaps stay as set. */
export function holds(
  state: PlannerState,
  topics: (Practiced & { id: string; subject: SubjectCode })[],
): { all: Hold; topics: Map<string, Hold> } {
  const cfg = reviewConfig(state.settings);
  const none = { all: { by: 1, questions: 0 }, topics: new Map<string, Hold>() };
  if (cfg.custom || state.settings.learn?.memory === false) return none;
  const found = topics.flatMap((t) =>
    climb(t, cfg)
      .reviews.filter((r) => r.pct != null && r.gap > 0)
      .map((r) => ({ ...r, topic: t.id, subject: t.subject, say: verdict(r, cfg.keepMark) })),
  );
  if (!found.length) return none;
  const last = found.reduce((a, r) => (r.date > a ? r.date : a), '');
  type Sum = { top: number; weight: number; questions: number };
  const sums = new Map<string, Sum>();
  for (const r of found) {
    const w = Math.min(r.questions, 40) * 0.5 ** (daysBetween(r.date, last) / HALF_LIFE);
    for (const key of ['', r.subject, r.topic]) {
      const s = sums.get(key) ?? { top: 0, weight: 0, questions: 0 };
      s.top += w * r.say;
      s.weight += w;
      s.questions += r.questions;
      sums.set(key, s);
    }
  }
  // each level starts from the one above it
  const level = (key: string, prior: number, from: number) => {
    const s = sums.get(key);
    return s ? (s.top + prior * from) / (s.weight + prior) : from;
  };
  const hold = (key: string, value: number): Hold => ({
    by: Math.max(HOLD_MIN, Math.min(HOLD_MAX, Math.exp(value))),
    questions: Math.round(sums.get(key)?.questions ?? 0),
  });
  const all = level('', PRIOR.all, 0);
  return {
    all: hold('', all),
    topics: new Map(topics.map((t) => [t.id, hold(t.id, level(t.id, PRIOR.topic, level(t.subject, PRIOR.subject, all)))])),
  };
}

/** A gap of the ladder for a topic, in whole days. */
export const gapFor = (days: number, by = 1): number => Math.max(1, Math.round(days * by));

/** What the factor changed, for the reason of a set; nothing when it is small. */
export const holdNote = (by = 1): string =>
  by <= 0.85 ? ' (sooner than usual: earlier reviews went less well)' : by >= 1.2 ? ' (later than usual: earlier reviews went well)' : '';
