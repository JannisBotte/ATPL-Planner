import { addDays, daysBetween, weekday } from '../domain/dates';
import type { DayType, Exam, ISODate, Phase, PlannerState, Settings, SubjectCode, TimetableEntry } from '../domain/types';

export const lbaExams = (state: PlannerState) => state.exams.filter((e) => e.kind === 'lba').sort((a, b) => (a.date < b.date ? -1 : 1));
export const progressTests = (state: PlannerState) => state.exams.filter((e) => e.kind === 'pt').sort((a, b) => (a.date < b.date ? -1 : 1));

export function lbaWindow(state: PlannerState): { start: ISODate; end: ISODate } | null {
  const l = lbaExams(state);
  if (!l.length) return null;
  return { start: l[0].date, end: l.reduce((m, e) => (e.endDate > m ? e.endDate : m), l[0].endDate) };
}

export const mockStart = (state: PlannerState) => {
  const w = lbaWindow(state);
  return w ? addDays(w.start, -state.settings.mockDays) : null;
};

export interface PhaseInfo {
  phase: Phase;
  exam?: Exam;
  /** For LBA days: 1-based day of the exam window. */
  examDay?: number;
}

export function phaseOf(date: ISODate, state: PlannerState): PhaseInfo {
  const w = lbaWindow(state);
  if (w) {
    if (date > w.end) return { phase: 'after' };
    if (date >= w.start) {
      const exam = lbaExams(state).find((e) => date >= e.date && date <= e.endDate);
      return { phase: 'lba', exam, examDay: daysBetween(w.start, date) + 1 };
    }
    if (date === addDays(w.start, -1)) return { phase: 'eve' };
    if (date >= addDays(w.start, -state.settings.mockDays)) return { phase: 'mock' };
  }
  if (date < state.settings.planStart) return { phase: 'before' };
  for (const pt of progressTests(state)) {
    if (date >= pt.date && date <= pt.endDate) return { phase: 'pt', exam: pt };
    if (pt.prepDays > 0 && date >= addDays(pt.date, -pt.prepDays) && date < pt.date) return { phase: 'ptPrep', exam: pt };
  }
  if (date > state.settings.courseEnd) return { phase: 'sprint' };
  return { phase: 'course' };
}

export const entriesOn = (state: PlannerState, date: ISODate): TimetableEntry[] => state.timetable.filter((e) => e.date === date);
export const isLesson = (e: TimetableEntry) => e.kind === 'class' || e.kind === 'selfStudy';

/** School day, day off, or a full study day without school. */
export function dayTypeOf(date: ISODate, state: PlannerState, info = phaseOf(date, state)): DayType {
  const { phase, exam } = info;
  if (phase === 'sprint' || phase === 'mock' || phase === 'eve' || phase === 'lba' || phase === 'after') return 'study';
  const es = entriesOn(state, date);
  if (phase === 'ptPrep' && exam?.noSchoolDuringPrep && !es.some(isLesson)) return 'study';
  if (es.some(isLesson)) return 'school';
  if (es.some((e) => e.kind === 'free' || e.kind === 'holiday')) return 'off';
  return state.settings.weekendDays.includes(weekday(date)) ? 'off' : 'school';
}

export function minutesAvailable(date: ISODate, state: PlannerState, info = phaseOf(date, state)): number {
  const s: Settings = state.settings;
  if (s.restDays.includes(date)) return 0;
  if (info.phase === 'before' || info.phase === 'after' || info.phase === 'pt') return 0;
  const base = s.dayProfiles[dayTypeOf(date, state, info)];
  if (info.phase === 'eve') return Math.min(base, 45);
  if (info.phase === 'lba') return Math.min(base, 30);
  return base;
}

/** The next exam (PT or LBA) on or after a date that includes the subject. */
export function nextExamFor(state: PlannerState, code: SubjectCode, date: ISODate): Exam | null {
  return (
    state.exams
      .filter((e) => e.endDate >= date && e.subjects.includes(code))
      .sort((a, b) => (a.date < b.date ? -1 : 1))[0] ?? null
  );
}

/** Subject status on a date: an explicit status, or "in class" from its first lesson in the timetable. */
export function subjectStatusOn(state: PlannerState, code: SubjectCode, date: ISODate) {
  const st = state.subjectStatus[code] ?? 'notStarted';
  if (st !== 'notStarted') return st;
  return state.timetable.some((e) => isLesson(e) && e.subject === code && e.date <= date) ? 'inClass' : 'notStarted';
}

/** Topics taught by a date: from timetable lessons. */
export function taughtTopics(state: PlannerState, date: ISODate): Map<string, ISODate> {
  const m = new Map<string, ISODate>();
  for (const e of state.timetable)
    if (isLesson(e) && e.date <= date) for (const t of e.topics ?? []) if (!m.has(t) || e.date > m.get(t)!) m.set(t, e.date);
  return m;
}
