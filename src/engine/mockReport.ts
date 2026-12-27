/** What the mocks of a day say: pass or not, against the one before, and where the points went. Pure. */
import { PASS_MARK, SUBJECT, topicById } from '../domain/syllabus';
import type { ISODate, PlannerState, SubjectCode } from '../domain/types';
import { examPct, isExamMode } from './mockResult';
import { partsByTopic } from './model';

export interface MockLoss {
  topic: string;
  title: string;
  wrong: number;
  questions: number;
}

export interface MockReport {
  id: string;
  code: SubjectCode;
  final: boolean;
  /** As the exam would count it: questions left open are wrong. */
  pct: number;
  /** Questions above the pass mark (negative: missing) in an exam of this subject. */
  margin: number;
  /** Against the last one in the subject before it. */
  change: number | null;
  open: number;
  /** The topics that cost the most, the most first; empty when the bank did not report answers per topic. */
  lost: MockLoss[];
}

/** One wrong answer in a topic is chance. */
const LOST_MIN = 2;
const LOST_SHOWN = 2;

export function mockReports(state: PlannerState, date: ISODate): MockReport[] {
  const exams = state.logs
    .map((l, i) => ({ l, i, pct: isExamMode(l.mode) && l.bank === 'atplq' ? examPct(l) : null }))
    .filter((x) => x.pct != null && x.l.date <= date)
    .sort((a, b) => a.l.date.localeCompare(b.l.date) || (a.l.at ?? '').localeCompare(b.l.at ?? '') || a.i - b.i);
  return exams.flatMap(({ l, pct }, k) => {
    if (l.date !== date) return [];
    const before = exams
      .slice(0, k)
      .filter((x) => x.l.subject === l.subject)
      .at(-1);
    const n = SUBJECT[l.subject].examQuestions;
    const lost = [...(partsByTopic(l) ?? [])]
      .map(([topic, p]) => ({
        topic,
        title: topicById(topic)?.topic.title ?? topic,
        wrong: Math.round(p.questions - p.correct),
        questions: Math.round(p.questions),
      }))
      .filter((x) => x.wrong >= LOST_MIN)
      .sort((a, b) => b.wrong - a.wrong || a.questions - b.questions)
      .slice(0, LOST_SHOWN);
    return [
      {
        id: l.id,
        code: l.subject,
        final: l.mode === 'last100',
        pct: Math.round(pct!),
        // whole questions right in an exam against those needed to pass
        margin: Math.round((pct! / 100) * n) - Math.ceil((PASS_MARK / 100) * n),
        change: before ? Math.round(pct!) - Math.round(before.pct!) : null,
        open: l.skipped ?? 0,
        lost,
      },
    ];
  });
}
