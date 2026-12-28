import { addDays, daysBetween } from '../domain/dates';
import type { ISODate, PlannerState, SubjectCode } from '../domain/types';
import { lbaExams, lbaWindow, phaseOf, progressTests } from './phases';

export interface ExamDay {
  kind: 'pt' | 'lba';
  name: string;
  /** Which day of the exam this is, from 1, and how many it has. */
  day: number;
  days: number;
  /** What is asked today; empty when nobody has said yet. */
  subjects: SubjectCode[];
  /** What is asked tomorrow, when the exam goes on. */
  tomorrow: SubjectCode[];
}

/** The exam written on a date, or null. The LBA days count as one exam; days without one in between are no exam days. */
export function examOn(state: PlannerState, date: ISODate): ExamDay | null {
  const { phase, exam } = phaseOf(date, state);
  if (phase === 'pt' && exam) {
    // progress tests on days next to each other that share a name are one test over several days
    const on = (d: ISODate) => progressTests(state).filter((e) => e.name === exam.name && d >= e.date && d <= e.endDate);
    let from = date;
    let to = date;
    while (on(addDays(from, -1)).length) from = addDays(from, -1);
    while (on(addDays(to, 1)).length) to = addDays(to, 1);
    const asked = (d: ISODate) => [...new Set(on(d).flatMap((e) => e.subjects))];
    return {
      kind: 'pt',
      name: exam.name,
      day: daysBetween(from, date) + 1,
      days: daysBetween(from, to) + 1,
      subjects: asked(date),
      // one entry over several days says nothing about which day asks what
      tomorrow: exam.endDate > date ? [] : asked(addDays(date, 1)),
    };
  }
  const w = lbaWindow(state, date);
  if (phase !== 'lba' || !exam || !w) return null;
  const asked = (d: ISODate) => [
    ...new Set(
      lbaExams(state)
        .filter((e) => d >= e.date && d <= e.endDate)
        .flatMap((e) => e.subjects),
    ),
  ];
  return {
    kind: 'lba',
    name: 'LBA',
    day: daysBetween(w.start, date) + 1,
    days: daysBetween(w.start, w.end) + 1,
    subjects: asked(date),
    tomorrow: exam.endDate > date ? [] : asked(addDays(date, 1)),
  };
}

/** A day's exams count as written from this hour on; the planner does not know their times. */
const WRITTEN_BY = 14;

/** Whether the exams of a day are still ahead at an hour of that day. */
export const examAhead = (state: PlannerState, date: ISODate, hour: number): boolean => hour < WRITTEN_BY && !!examOn(state, date);

export interface CourseTotals {
  questions: number;
  studyDays: number;
  mocks: number;
  /** Mean score over all questions with a score. */
  avg: number | null;
}

/** What the whole course came to, for the days after the last exam. */
export function courseTotals(state: PlannerState): CourseTotals {
  const scored = state.logs.filter((l) => l.pct != null && l.questions > 0);
  const n = scored.reduce((a, l) => a + l.questions, 0);
  return {
    questions: state.logs.reduce((a, l) => a + l.questions, 0),
    studyDays: new Set(state.logs.filter((l) => l.questions > 0).map((l) => l.date)).size,
    mocks: state.logs.filter((l) => l.mode === 'mock').length,
    avg: n ? Math.round(scored.reduce((a, l) => a + l.pct! * l.questions, 0) / n) : null,
  };
}
