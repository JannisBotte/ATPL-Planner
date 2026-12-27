/**
 * The ATPL theory as a licence to fill in: one field per subject, stamped as it gets there. First by the school's
 * progress test, then when it is ready for the LBA by your results, at last by the LBA exam itself. Pure.
 */
import { PASS_MARK, SAFE_MARK, SUBJECTS } from '../domain/syllabus';
import type { Exam, ISODate, PlannerState, ResultLog, SubjectCode } from '../domain/types';
import { examReadiness, READY_SEEN, type SubjectReadiness } from './insights';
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
    if (level === 'ready' || state.settings.ready?.[code]) return { code, coverage, stage: 'ready' };
    if (pt) return { code, coverage, stage: 'pt', ...pt };
    return { code, coverage, stage: level === 'open' ? 'open' : 'started' };
  });
}

/** Subjects exam-ready now whose first day is not kept yet, with the day of the result that got them there. */
export function newlyReady(state: PlannerState): Partial<Record<SubjectCode, ISODate>> {
  const out: Partial<Record<SubjectCode, ISODate>> = {};
  for (const { code, level } of readiness(state))
    if (level === 'ready' && !state.settings.ready?.[code]) {
      const last = state.logs.reduce((a, l) => (l.subject === code && l.date > a ? l.date : a), '');
      if (last) out[code] = last;
    }
  return out;
}

export interface Stamp {
  code: SubjectCode;
  kind: 'pt' | 'ready' | 'lba';
  date: ISODate;
  /** What it adds: a subject has 1 with the progress test, 2 once exam-ready and 3 with the LBA, however it got there. */
  worth: number;
}
const VALUE = { pt: 1, ready: 2, lba: 3 };

/** Every stamp in your licence, the first one first. */
export function stampsOf(state: PlannerState): Stamp[] {
  const pts = ptsOf(state);
  const lba = lbaOf(state);
  const ready = { ...newlyReady(state), ...state.settings.ready };
  const all: Omit<Stamp, 'worth'>[] = SUBJECTS.flatMap(({ code }) => {
    const [p, l] = [best(pts, code), best(lba, code)];
    return [
      ...(p ? [{ code, kind: 'pt' as const, date: p.exam.date }] : []),
      ...(ready[code] ? [{ code, kind: 'ready' as const, date: ready[code] }] : []),
      ...(l ? [{ code, kind: 'lba' as const, date: l.exam.date }] : []),
    ];
  }).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : VALUE[a.kind] - VALUE[b.kind]));
  const has = new Map<SubjectCode, number>();
  return all.map((s) => {
    const before = has.get(s.code) ?? 0;
    const now = Math.max(before, VALUE[s.kind]);
    has.set(s.code, now);
    return { ...s, worth: now - before };
  });
}

/** The subject closest to being exam-ready, with what is still missing; null without one under way. */
export function nextStamp(state: PlannerState): { code: SubjectCode; coverage: number; score: number } | null {
  const open = new Set(
    licence(state)
      .filter((e) => e.stage === 'pt' || e.stage === 'started')
      .map((e) => e.code),
  );
  const list = readiness(state)
    .filter((r) => open.has(r.code) && r.coverage > 0 && r.score != null)
    .map(({ code, coverage, score, mocks }) => ({ code, coverage, score: Math.min(score!, mocks ?? 100) }));
  const near = (x: (typeof list)[number]) => Math.min(1, x.coverage / READY_SEEN) * Math.min(1, x.score / SAFE_MARK);
  return list.sort((a, b) => near(b) - near(a))[0] ?? null;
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
