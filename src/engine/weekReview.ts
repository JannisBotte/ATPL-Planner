/** The week looked back on: which subjects moved, and what the next one holds. Pure, only from your own results and plan. */
import { addDays, daysBetween, weekday } from '../domain/dates';
import { SUBJECTS } from '../domain/syllabus';
import type { Exam, ISODate, PlannerState, ResultLog, SubjectCode } from '../domain/types';
import { buildModel } from './model';
import { forecast } from './planner';
import { mondayOf } from './progressCharts';

export interface Moved {
  code: SubjectCode;
  /** Recent score before the week, null when it had none, and at its end. */
  before: number | null;
  after: number;
  /** New questions of the week. */
  fresh: number;
}
export interface WeekReview {
  from: ISODate;
  to: ISODate;
  /** Subjects that went up or were started, the largest step first. */
  up: Moved[];
  /** Subjects that fell by a few points, the largest step first. */
  down: Moved[];
  next: {
    questions: number;
    days: number;
    /** The subjects with the most questions. */
    subjects: SubjectCode[];
    exams: Exam[];
  };
}

/** Questions a subject needs in the week before its change says something. */
const ENOUGH = 20;
/** Points a score has to fall to be named: less is chance. */
const FELL = 3;
/** Questions a week needs to be looked back on. */
const LEAST = 50;

/** On a Sunday the week that ends, on a Monday the one before; null on other days and after a week with little in it. */
export function weekReview(state: PlannerState, date: ISODate): WeekReview | null {
  const wd = weekday(date);
  if (wd > 1) return null;
  const from = mondayOf(wd ? addDays(date, -1) : date);
  const to = addDays(from, 6);
  const did = state.logs.filter((l) => l.mode !== 'preview' && l.questions > 0);
  const week = did.filter((l) => l.date >= from && l.date <= to);
  const sum = (logs: ResultLog[]) => logs.reduce((a, l) => a + l.questions, 0);
  if (sum(week) < LEAST) return null;

  const [was, is] = [addDays(from, -1), to].map((end) => buildModel(state, addDays(end, 1)));
  const moved = SUBJECTS.flatMap(({ code }): Moved[] => {
    const own = week.filter((l) => l.subject === code);
    const [a, b] = [was, is].map((m) => m.subjects[code].score);
    if (b == null || sum(own.filter((l) => l.pct != null)) < ENOUGH) return [];
    return [{ code, before: a == null ? null : Math.round(a), after: Math.round(b), fresh: sum(own.filter((l) => l.mode === 'unseen')) }];
  });
  const step = (m: Moved) => m.after - (m.before ?? m.after);

  const start = addDays(to, 1);
  const days = forecast(state, date, daysBetween(date, start) + 7).filter((d) => d.date >= start);
  const per = new Map<SubjectCode, number>();
  for (const { plan } of days) for (const t of plan.tasks) per.set(t.subject, (per.get(t.subject) ?? 0) + t.questions);
  const end = addDays(start, 6);
  return {
    from,
    to,
    up: moved.filter((m) => m.before == null || step(m) > 0).sort((a, b) => step(b) - step(a) || b.fresh - a.fresh),
    down: moved.filter((m) => step(m) <= -FELL).sort((a, b) => step(a) - step(b)),
    next: {
      questions: [...per.values()].reduce((a, x) => a + x, 0),
      days: days.filter((d) => d.plan.tasks.length).length,
      subjects: [...per].sort((a, b) => b[1] - a[1]).map(([code]) => code),
      exams: state.exams.filter((e) => e.date <= end && e.endDate >= start).sort((a, b) => (a.date < b.date ? -1 : 1)),
    },
  };
}
