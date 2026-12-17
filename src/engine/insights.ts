/**
 * Short answers to "where do I stand?": how ready you are for an exam, subject by subject, and which
 * topics score lowest. Pure: built from the same model the planner uses.
 */
import { PASS_MARK, SAFE_MARK, SUBJECT } from '../domain/syllabus';
import type { Exam, ISODate, PlannerState, SubjectCode } from '../domain/types';
import { buildModel, type Model } from './model';
import { examSubjects } from './phases';

export type Readiness = 'ready' | 'close' | 'behind' | 'open';

export interface SubjectReadiness {
  code: SubjectCode;
  /** Share of the exam's question bank seen, 0..1 (FreeTAS for a progress test, ATPLQ for the LBA). */
  coverage: number;
  /** Recent score over all banks, or null without results. */
  score: number | null;
  /** Average of the last two mocks (LBA only). */
  mocks: number | null;
  level: Readiness;
}

/** Thresholds: ready = safe mark and most of the bank seen; close = pass mark and half of it. */
export function levelOf(coverage: number, score: number | null, mocks: number | null = null): Readiness {
  if (score == null && coverage === 0) return 'open';
  const s = Math.min(score ?? 0, mocks ?? Infinity);
  if (s >= SAFE_MARK && coverage >= 0.8) return 'ready';
  if (s >= PASS_MARK && coverage >= 0.5) return 'close';
  return 'behind';
}

export function examReadiness(state: PlannerState, exam: Exam, models?: { atplq: Model; freetas: Model }): SubjectReadiness[] {
  const atplq = models?.atplq ?? buildModel(state, null, 'atplq');
  const freetas = models?.freetas ?? buildModel(state, null, 'freetas');
  const bank = exam.kind === 'pt' ? freetas : atplq;
  return examSubjects(state, exam).subjects.map((code) => {
    const sm = bank.subjects[code];
    const coverage = sm.total > 0 ? Math.min(1, sm.seen / sm.total) : 0;
    const score = atplq.subjects[code].score ?? freetas.subjects[code].score;
    const last2 = atplq.subjects[code].mocks.slice(-2);
    const mocks = exam.kind === 'lba' && last2.length ? last2.reduce((a, m) => a + m.pct, 0) / last2.length : null;
    return { code, coverage, score, mocks, level: levelOf(coverage, score, mocks) };
  });
}

export interface WeakTopic {
  id: string;
  subject: SubjectCode;
  title: string;
  score: number;
  lastPractice: ISODate | null;
}

/** Practised topics with the lowest recent score below the safe mark, lowest first. */
export function weakTopics(state: PlannerState, n = 5, model?: Model): WeakTopic[] {
  const m = model ?? buildModel(state, null, 'atplq');
  return Object.values(m.topics)
    .filter((t) => t.score != null && t.score < SAFE_MARK && t.practices.length > 0)
    .sort((a, b) => a.score! - b.score!)
    .slice(0, n)
    .map((t) => ({
      id: t.id,
      subject: t.subject,
      title: SUBJECT[t.subject].topics.find((x) => x.id === t.id)!.title,
      score: Math.round(t.score!),
      lastPractice: t.lastPractice,
    }));
}
