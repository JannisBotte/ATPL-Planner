/**
 * One mission a week, chosen on Monday from where you stand then: bring your weakest subject under way a few points up,
 * or, when every subject is safe or an exam is due, finish so many days with every set done. Pure.
 */
import { addDays, daysBetween } from '../domain/dates';
import { SAFE_MARK, SUBJECTS } from '../domain/syllabus';
import type { ISODate, PlannerState, ResultLog, SubjectCode } from '../domain/types';
import { buildModel } from './model';
import { goldDay } from './momentum';
import { minutesAvailable, writtenSubjects } from './phases';
import { mondayOf } from './progressCharts';

export type Mission = {
  /** Where you began, are now and want to be. */
  from: number;
  now: number;
  to: number;
  done: boolean;
  /** The day it was done. */
  on: ISODate | null;
} & ({ kind: 'score'; code: SubjectCode } | { kind: 'gold' });

/** Points to gain, and the scored questions of the last two weeks that show a subject is under way. */
const [GAIN, UNDER_WAY] = [3, 40];
/** Golden days asked for: this share of the week's study days, at most so many. */
const [GOLD_SHARE, GOLD_MOST] = [0.6, 4];

export function missionOf(state: PlannerState, date: ISODate): Mission | null {
  const monday = mondayOf(date);
  const eve = addDays(monday, -1);
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const until = (d: ISODate) => state.logs.filter((l) => l.date <= d);
  const scoreOf = (code: SubjectCode, d: ISODate) => buildModel(state, addDays(d, 1), 'atplq').subjects[code].score;
  const real = (l: ResultLog) => l.mode !== 'preview' && l.bank === 'atplq' && l.pct != null;

  if (!state.exams.some((e) => e.date <= week[6] && e.endDate >= monday)) {
    const written = writtenSubjects(state, monday);
    const recent = until(eve).filter((l) => real(l) && daysBetween(l.date, monday) <= 14);
    const model = buildModel(state, monday, 'atplq');
    const weakest = SUBJECTS.map(({ code }) => ({ code, score: model.subjects[code].score }))
      .filter(
        ({ code, score }) =>
          score != null &&
          Math.round(score) < SAFE_MARK &&
          !written.has(code) &&
          recent.filter((l) => l.subject === code).reduce((a, l) => a + l.questions, 0) >= UNDER_WAY,
      )
      .sort((a, b) => a.score! - b.score!)[0];
    if (weakest) {
      const { code } = weakest;
      const from = Math.round(weakest.score!);
      const to = from + GAIN;
      // reached once is reached, whatever comes later in the week
      const days = week.filter((d) => d <= date && state.logs.some((l) => l.date === d && l.subject === code && real(l)));
      const scores = days.map((d) => Math.round(scoreOf(code, d) ?? from));
      const at = scores.findIndex((x) => x >= to);
      const done = at >= 0;
      return { kind: 'score', code, from, now: done ? Math.max(...scores) : (scores.at(-1) ?? from), to, done, on: done ? days[at] : null };
    }
  }
  const study = week.filter((d) => minutesAvailable(d, state) > 0).length;
  if (!study) return null;
  const to = Math.min(GOLD_MOST, Math.ceil(study * GOLD_SHARE));
  const gold = week.filter((d) => d <= date && goldDay(state, d));
  return { kind: 'gold', from: 0, now: gold.length, to, done: gold.length >= to, on: gold[to - 1] ?? null };
}

/** The first Monday whose mission brings a joker. */
const FIRST: ISODate = '2026-12-28';

/** Missions of this week and the last one that are done and not kept yet: their Monday and the day they were done. */
export function missionsToKeep(state: PlannerState, date: ISODate): Record<ISODate, ISODate> {
  const out: Record<ISODate, ISODate> = {};
  const monday = mondayOf(date);
  for (const [m, d] of [
    [addDays(monday, -7), addDays(monday, -1)],
    [monday, date],
  ]) {
    // prettier-ignore
    if (m < FIRST || state.settings.missions?.[m]) continue;
    const on = missionOf(state, d)?.on;
    if (on) out[m] = on;
  }
  return out;
}
