/**
 * The FreeTAS questions a progress test asks from, and when to start on them. FreeTAS is the school's
 * bank: the planner uses it only to get ready for a progress test, early enough to get through the
 * test's questions by its first day, and ATPLQ on every other day. Pure.
 */
import { addDays } from '../domain/dates';
import { FREETAS_PT_POOLS, ptPoolOf } from '../domain/freetasPts';
import { SUBJECT } from '../domain/syllabus';
import type { Exam, ISODate, PlannerState, SubjectCode } from '../domain/types';
import { topicTotalOf, unseenLeft, type Model } from './model';
import { examSubjects, minutesAvailable, phaseOf, progressTests } from './phases';

export interface PoolTopic {
  topic: string;
  subject: SubjectCode;
  /** The test's questions on the topic. */
  count: number;
  /** Of those, not answered yet. */
  left: number;
}

/** A topic's questions over every test's pool, so questions seen for an earlier test count there first. */
const allTests = (topic: string) => Object.values(FREETAS_PT_POOLS).reduce((a, p) => a + (p[topic] ?? 0), 0);

/**
 * The FreeTAS questions of a progress test, per topic, and how many are left. From the bank exports when
 * they had the test (only its subjects, if you set them); otherwise every topic of its subjects, sized by
 * your FreeTAS counts.
 */
export function ptPool(state: PlannerState, pt: Exam, model: Model): PoolTopic[] {
  const known = ptPoolOf(pt.name);
  // subjects you set for the test narrow its pool down
  const only = pt.subjects.length ? new Set<string>(pt.subjects) : null;
  const entries: [string, number][] = known
    ? Object.entries(known).filter(([topic]) => !only || only.has(topic.slice(0, 3)))
    : examSubjects(state, pt).subjects.flatMap((code) =>
        SUBJECT[code].topics.map((t): [string, number] => [t.id, topicTotalOf(state, t.id, 'freetas').v]),
      );
  return entries
    .filter(([topic]) => model.topics[topic])
    .map(([topic, count]) => {
      const m = model.topics[topic];
      const seen = known ? Math.max(0, m.seen - Math.max(0, allTests(topic) - count)) : count - unseenLeft(m);
      return { topic, subject: m.subject, count, left: Math.max(0, Math.round(count - seen)) };
    });
}

/** Extra room on top of the time the questions need, for wrong answers and slower days. */
export const PT_BUFFER = 1.15;
/** How far ahead a progress test is looked at. */
export const PT_LOOKAHEAD = 70;

export interface PtWindow {
  pt: Exam;
  pool: PoolTopic[];
  /** Minutes the questions left need. */
  need: number;
  /** In the prep days set for the test (rather than started early for its pool). */
  prep: boolean;
}

/**
 * The progress test to work on with FreeTAS today, if any: the next test once the time its questions
 * left need (with a buffer) no longer fits into its share of the days after today, and always in its
 * prep days. Starts as late as possible but early enough, and earlier by itself when you fall behind.
 */
export function ptWindow(
  state: PlannerState,
  date: ISODate,
  model: Model,
  minutesPerQuestion: (code: SubjectCode) => number,
): PtWindow | null {
  const pt = progressTests(state).find((e) => e.date > date);
  if (!pt || addDays(date, PT_LOOKAHEAD) < pt.date) return null;
  const pool = ptPool(state, pt, model);
  const need = pool.reduce((a, p) => a + p.left * minutesPerQuestion(p.subject), 0);
  const prep = phaseOf(date, state).phase === 'ptPrep';
  if (prep) return { pt, pool, need, prep };
  if (need <= 0) return null;
  const share = state.settings.ptPrepShare;
  let room = 0;
  for (let d = addDays(date, 1); d < pt.date; d = addDays(d, 1)) {
    room += minutesAvailable(d, state) * share;
    if (room >= need * PT_BUFFER) return null;
  }
  return { pt, pool, need, prep };
}
