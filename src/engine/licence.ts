/**
 * The ATPL theory as a licence to fill in: one field per subject, stamped as it gets there. First by the school's
 * progress test, then when it is ready for the LBA by your results, at last by the LBA exam itself. Pure.
 */
import { PASS_MARK, SUBJECTS } from '../domain/syllabus';
import type { Exam, ISODate, PlannerState, ResultLog, SubjectCode } from '../domain/types';
import { examReadiness, type SubjectReadiness } from './insights';
import { lbaExams, ptBlocks } from './phases';

/** open: nothing done yet; started: some results; pt: progress test passed; ready: exam-ready by your results; lba: exam passed. */
export type Stage = 'open' | 'started' | 'pt' | 'ready' | 'lba';
export interface Endorsement {
  code: SubjectCode;
  stage: Stage;
  /** Score of the exam that gave the stamp. */
  pct?: number;
  /** Its name and day. */
  exam?: { name: string; date: ISODate };
  /** Share of the ATPLQ questions seen, 0..1. */
  coverage: number;
}

/** The best result of a subject over some exams, and where it was. */
function best(exams: { name: string; date: ISODate; days: Exam[] }[], code: SubjectCode) {
  let out: { pct: number; exam: { name: string; date: ISODate } } | null = null;
  for (const e of exams)
    for (const d of e.days) {
      const pct = d.scores?.[code];
      if (pct != null && (!out || pct > out.pct)) out = { pct, exam: { name: e.name, date: d.date } };
    }
  return out && out.pct >= PASS_MARK ? out : null;
}

/** How ready each subject is for the LBA, kept while the state stands. */
const READY = new WeakMap<PlannerState, SubjectReadiness[]>();
function readiness(state: PlannerState): SubjectReadiness[] {
  let v = READY.get(state);
  if (!v) {
    const all: Exam = { id: '', kind: 'lba', name: 'LBA', date: '', endDate: '', prepDays: 0, subjects: SUBJECTS.map((s) => s.code) };
    READY.set(state, (v = examReadiness(state, all)));
  }
  return v;
}
const ptsOf = (state: PlannerState) => ptBlocks(state).map((b) => ({ name: b.name, date: b.from, days: b.days }));
const lbaOf = (state: PlannerState) => lbaExams(state).map((e) => ({ name: 'LBA', date: e.date, days: [e] }));

export function licence(state: PlannerState): Endorsement[] {
  const pts = ptsOf(state);
  const lba = lbaOf(state);
  return readiness(state).map(({ code, coverage, level }) => {
    const exam = best(lba, code);
    if (exam) return { code, coverage, stage: 'lba', ...exam };
    const pt = best(pts, code);
    if (level === 'ready') return { code, coverage, stage: 'ready' };
    if (pt) return { code, coverage, stage: 'pt', ...pt };
    return { code, coverage, stage: level === 'open' ? 'open' : 'started' };
  });
}

/** What a result changed for its subject: the score before and with it, and whether it is exam-ready since. */
export function gainOf(
  state: PlannerState,
  log: ResultLog,
): { code: SubjectCode; before: number | null; after: number | null; ready: boolean } {
  const old = { ...state, logs: state.logs.filter((l) => l !== log) };
  const [a, b] = [old, state].map((s) => readiness(s).find((r) => r.code === log.subject)!);
  return { code: log.subject, before: a.score, after: b.score, ready: b.level === 'ready' && a.level !== 'ready' };
}
