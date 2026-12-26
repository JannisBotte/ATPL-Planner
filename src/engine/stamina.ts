/**
 * How long you stay sharp on a day. Within each day, the sets after so many hours of study are compared with the ones
 * before, each against your usual score in its subject and kind of set, so a hard subject in the evening is not taken
 * for tiredness. Only a drop that shows on several days counts. Pure; only from your own results.
 */
import { addDays, dayOf } from '../domain/dates';
import { examMinutesPerQuestion } from '../domain/syllabus';
import type { PlannerState, ResultLog } from '../domain/types';
import { logHabits, pctOf } from './habits';
import { isExamMode } from './mockResult';

export interface Stamina {
  /** Minutes of study on a day after which your score falls. */
  after: number;
  /** Points it falls by. */
  drop: number;
  /** Days that show it. */
  days: number;
}

/** Study time looked at, minutes. */
const LIMITS = [60, 90, 120, 180, 240];
/** Days with sets on both sides of the limit it takes. */
export const STAMINA_MIN_DAYS = 6;
/** A smaller drop changes nothing; it also has to be this many times its own uncertainty. */
const MIN_DROP = 4;
const SURE = 2.5;
/** Results older than this say little about you now. */
const BACK = 90;
/** Questions with which a subject's usual score is held near your score as a whole. */
const PRIOR = 60;
const MIN_SET = 5;

const kindOf = (l: ResultLog) => (l.mode === 'unseen' ? 'new' : l.mode === 'wrong' ? 'wrong' : 'seen');
const cache = new WeakMap<ResultLog[], Stamina | null>();

export function stamina(state: PlannerState): Stamina | null {
  const hit = cache.get(state.logs);
  if (hit !== undefined) return hit;
  const out = find(state);
  cache.set(state.logs, out);
  return out;
}

function find(state: PlannerState): Stamina | null {
  const last = state.logs.reduce((a, l) => (l.date > a ? l.date : a), '');
  if (!last) return null;
  const from = addDays(last, -BACK);
  const logs = state.logs.filter((l) => l.date >= from && l.mode !== 'preview');
  const scored = (l: ResultLog) => l.questions >= MIN_SET && !isExamMode(l.mode) && pctOf(l) != null;

  // your usual score: by kind of set, then by subject within it
  const sums = new Map<string, { top: number; n: number }>();
  for (const l of logs.filter(scored))
    for (const k of [kindOf(l), `${kindOf(l)}|${l.subject}`]) {
      const s = sums.get(k) ?? { top: 0, n: 0 };
      s.top += pctOf(l)! * l.questions;
      s.n += l.questions;
      sums.set(k, s);
    }
  const usual = (l: ResultLog) => {
    const all = sums.get(kindOf(l))!;
    const own = sums.get(`${kindOf(l)}|${l.subject}`)!;
    return (own.top + (PRIOR * all.top) / all.n) / (own.n + PRIOR);
  };

  // the sets of each day in their order; a day whose order is not known says nothing
  const days = new Map<string, ResultLog[]>();
  for (const l of logs) days.set(l.date, [...(days.get(l.date) ?? []), l]);
  const pace = logHabits(state).overall?.factor ?? 1;
  const timed: { before: number; off: number; weight: number }[][] = [];
  for (const [date, ls] of days) {
    if (ls.length < 2 || ls.some((l) => !l.at || Number.isNaN(Date.parse(l.at)) || dayOf(l.at) !== date)) continue;
    if (new Set(ls.map((l) => l.at)).size < ls.length) continue;
    let before = 0;
    const row: (typeof timed)[number] = [];
    for (const l of [...ls].sort((a, b) => Date.parse(a.at!) - Date.parse(b.at!))) {
      if (scored(l)) row.push({ before, off: pctOf(l)! - usual(l), weight: Math.min(l.questions, 40) });
      before += l.minutes ?? l.questions * examMinutesPerQuestion(l.subject) * pace;
    }
    timed.push(row);
  }

  const mean = (xs: { off: number; weight: number }[]) =>
    xs.reduce((a, x) => a + x.off * x.weight, 0) / xs.reduce((a, x) => a + x.weight, 0);
  let best: (Stamina & { sure: number }) | null = null;
  for (const after of LIMITS) {
    const drops = timed.flatMap((row) => {
      const [early, late] = [row.filter((x) => x.before < after), row.filter((x) => x.before >= after)];
      return early.length && late.length ? [mean(early) - mean(late)] : [];
    });
    const n = drops.length;
    if (n < STAMINA_MIN_DAYS) continue;
    const drop = drops.reduce((a, x) => a + x, 0) / n;
    const error = Math.sqrt(drops.reduce((a, x) => a + (x - drop) ** 2, 0) / (n - 1) / n);
    const sure = drop / Math.max(error, 0.5);
    if (drop >= MIN_DROP && sure >= SURE && (!best || sure > best.sure)) best = { after, drop, days: n, sure };
  }
  return best && { after: best.after, drop: Math.round(best.drop), days: best.days };
}
