/**
 * The FreeTAS questions a progress test asks from, and when to start on them. FreeTAS is the school's
 * bank: the planner uses it only to get ready for a progress test, early enough to get through the
 * test's questions by its first day, and ATPLQ on every other day. Pure.
 */
import type { PaceSet } from './pace';
import { addDays } from '../domain/dates';
import { FREETAS_PT_POOLS, isCumulativePt, ptKey, ptPoolOf } from '../domain/freetasPts';
import { SUBJECT } from '../domain/syllabus';
import type { Exam, ISODate, PlannerState, SubjectCode } from '../domain/types';
import { topicTotalOf, unseenLeft, type Model } from './model';
import { examSubjects, isLesson, minutesAvailable, phaseOf, progressTests } from './phases';

export interface PoolTopic {
  topic: string;
  subject: SubjectCode;
  /** The test's questions on the topic. */
  count: number;
  /** Of those, not answered yet. */
  left: number;
  /** Wrong FreeTAS answers on the topic still open (not answered right again). */
  wrong: number;
}

/**
 * A topic's questions in the pools of the tests before this one, so questions seen for an earlier test
 * count there first. A later test's questions are not done yet, so they do not take any of them.
 */
const earlierTests = (topic: string, key: string | undefined) =>
  Object.entries(FREETAS_PT_POOLS).reduce((a, [k, p]) => a + (key && k < key ? (p[topic] ?? 0) : 0), 0);

/**
 * The FreeTAS questions of a progress test, per topic, and how many are left. From the bank exports when
 * they had the test (only its subjects, if you set them); otherwise every topic of its subjects, sized by
 * your FreeTAS counts.
 */
export function ptPool(state: PlannerState, pt: Exam, model: Model): PoolTopic[] {
  const known = ptPoolOf(pt.name);
  // the test over all others shares their questions: nothing done counts for another test first
  const key = isCumulativePt(pt.name) ? undefined : ptKey(pt.name);
  // subjects you set for the test narrow its pool down (not ones guessed from the timetable)
  const set = state.exams.find((e) => e.id === pt.id)?.subjects ?? pt.subjects;
  const only = set.length ? new Set<string>(set) : null;
  const entries: [string, number][] = known
    ? Object.entries(known).filter(([topic]) => !only || only.has(topic.slice(0, 3)))
    : examSubjects(state, pt).subjects.flatMap((code) =>
        SUBJECT[code].topics.map((t): [string, number] => [t.id, topicTotalOf(state, t.id, 'freetas').v]),
      );
  return entries
    .filter(([topic]) => model.topics[topic])
    .map(([topic, count]) => {
      const m = model.topics[topic];
      const seen = known ? Math.max(0, m.seen - earlierTests(topic, key)) : count - unseenLeft(m);
      return { topic, subject: m.subject, count, left: Math.max(0, Math.round(count - seen)), wrong: Math.round(m.wrongOpen) };
    });
}

/** Extra room on top of the time the questions need, for wrong answers and slower days. */
export const PT_BUFFER = 1.15;
/** The same for wrong answers: about one in four goes wrong again and comes back. */
export const WRONG_BUFFER = 1.4;
/** The most of the day's study time that goes to them. */
export const LESSON_FT_SHARE = 0.5;
/** Share of a prep day's FreeTAS for the test's reviews and wrong answers. */
export const PREP_REVIEW = 0.4;
/** How far ahead a progress test is looked at. */
export const PT_LOOKAHEAD = 70;

export interface PtWindow {
  pt: Exam;
  pool: PoolTopic[];
  /** Minutes the questions left need. */
  need: number;
  /** In the prep days set for the test (rather than started early for its pool). */
  prep: boolean;
  /**
   * The test asks all the others' content (PT6): your wrong answers come first, and the window starts
   * early enough for them; questions not seen yet fill the rest of FreeTAS's time.
   */
  cumulative: boolean;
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
  minutesPerQuestion: (code: SubjectCode, on: Omit<PaceSet, 'subject' | 'bank'>) => number,
): PtWindow | null {
  const pt = progressTests(state).find((e) => e.date > date);
  if (!pt || addDays(date, PT_LOOKAHEAD) < pt.date) return null;
  const pool = ptPool(state, pt, model);
  const cumulative = isCumulativePt(pt.name);
  const need = pool.reduce(
    (a, p) =>
      a + (cumulative ? p.wrong : p.left) * minutesPerQuestion(p.subject, { topics: [p.topic], mode: cumulative ? 'wrong' : 'unseen' }),
    0,
  );
  const prep = phaseOf(date, state).phase === 'ptPrep';
  if (prep) return { pt, pool, need, prep, cumulative };
  if (need <= 0) return null;
  const share = state.settings.ptPrepShare;
  const buffer = cumulative ? WRONG_BUFFER : PT_BUFFER;
  // on a day with lessons their own FreeTAS questions come first
  const lessons = new Set(state.timetable.filter((e) => isLesson(e) && e.topics?.length).map((e) => e.date));
  let room = 0;
  for (let d = addDays(date, 1); d < pt.date; d = addDays(d, 1)) {
    // in the prep days part of FreeTAS goes to reviews and wrong answers (PREP_REVIEW), not new questions
    const part = phaseOf(d, state).phase === 'ptPrep' ? (cumulative ? 1 : 1 - PREP_REVIEW) : lessons.has(d) ? 1 - LESSON_FT_SHARE : 1;
    room += minutesAvailable(d, state) * share * part;
    if (room >= need * buffer) return null;
  }
  return { pt, pool, need, prep, cumulative };
}
