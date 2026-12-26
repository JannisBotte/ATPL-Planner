/**
 * The ATPL theory as a licence to fill in: one field per subject, stamped as it gets there. First by the school's
 * progress test, then when it is ready for the LBA by your results, at last by the LBA exam itself. Pure.
 */
import { PASS_MARK, SUBJECTS } from '../domain/syllabus';
import type { Exam, ISODate, PlannerState, SubjectCode } from '../domain/types';
import { examReadiness } from './insights';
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

export function licence(state: PlannerState): Endorsement[] {
  const pts = ptBlocks(state).map((b) => ({ name: b.name, date: b.from, days: b.days }));
  const lba = lbaExams(state).map((e) => ({ name: 'LBA', date: e.date, days: [e] }));
  const all: Exam = { id: '', kind: 'lba', name: 'LBA', date: '', endDate: '', prepDays: 0, subjects: SUBJECTS.map((s) => s.code) };
  return examReadiness(state, all).map(({ code, coverage, level }) => {
    const exam = best(lba, code);
    if (exam) return { code, coverage, stage: 'lba', ...exam };
    const pt = best(pts, code);
    if (level === 'ready') return { code, coverage, stage: 'ready' };
    if (pt) return { code, coverage, stage: 'pt', ...pt };
    return { code, coverage, stage: level === 'open' ? 'open' : 'started' };
  });
}
