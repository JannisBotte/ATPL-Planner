/**
 * Spaced repetition per topic. A topic climbs a ladder of gaps (by default 1-3-7-14-30 days):
 * a pass (keep mark, 75 % by default) moves it one step on, 10 points more skip a step, and a pass
 * that came late (twice the gap or more) earns one step extra. Under the keep mark it goes back one
 * step, or starts again if set so. Practice long before a review is due changes the score but not
 * the step, so daily practice does not push a topic away too fast. Before an exam the gaps shrink
 * so every topic of the subject comes back in time. A topic with many questions right only once since they were wrong
 * comes back earlier, after half its gap at the soonest (openQuestions.ts). The gaps follow how long each topic stays with you (memory.ts). A practice without a result counts as passed.
 */
import { addDays, daysBetween } from '../domain/dates';
import { reviewConfig, type ReviewConfig } from '../domain/defaults';
import { PASS_MARK, SUBJECT, SUBJECTS } from '../domain/syllabus';
import type { ISODate, PlannerState } from '../domain/types';
import { climb, gapFor } from './memory';
import { buildModel, type TopicModel } from './model';
import { nextExamFor, notHadYet, taughtTopics, phaseOf } from './phases';

const STANDARD = reviewConfig({});

/** A lesson brings an "after the lesson" review only for this many days; older ones are covered by new questions and the ladder. */
export const AFTER_LESSON_DAYS = 3;

/** The lesson, if it is recent enough on `date` to call for an after-lesson review. */
export const recentLesson = (lesson: ISODate | null, date: ISODate): ISODate | null =>
  lesson && daysBetween(lesson, date) <= AFTER_LESSON_DAYS ? lesson : null;

export const stepOf = (m: Pick<TopicModel, 'practices'>, cfg: ReviewConfig = STANDARD): number => climb(m, cfg).step;

export interface DueReview {
  topic: string;
  step: number;
  /** Days past the due date (0 = due today). */
  overdue: number;
  /** A lesson happened after the last practice: review the new material first. */
  afterLesson: ISODate | null;
  dueDate: ISODate;
  /** So many questions were right only once so far, and brought it back earlier. */
  open?: number;
}

/**
 * When the topic is due next, from the later of its last practice and its last lesson.
 * With an exam ahead (and beforeExams on) the gap is at most half the days left and ends two days before it.
 */
export function nextDue(
  m: TopicModel,
  lesson: ISODate | null,
  cfg: ReviewConfig = STANDARD,
  exam: ISODate | null = null,
): { date: ISODate; step: number; afterLesson: ISODate | null; open?: number } | null {
  if (lesson && (!m.lastPractice || lesson > m.lastPractice)) return { date: addDays(lesson, 1), step: 0, afterLesson: lesson };
  if (!m.lastPractice) return null;
  const step = stepOf(m, cfg);
  let gap = gapFor(cfg.intervals[step], m.hold);
  if (cfg.beforeExams && exam && exam > m.lastPractice) {
    const left = daysBetween(m.lastPractice, exam);
    gap = Math.max(1, Math.min(gap, Math.floor(left / 2), left - 2));
  }
  const date = addDays(m.lastPractice, gap);
  // practised since they were counted (a test read without its answers): then nobody knows how they stand
  if (m.open && m.open.last >= m.lastPractice && gap > 3) {
    const half = addDays(m.lastPractice, Math.ceil(gap / 2));
    const early = m.open.again > half ? m.open.again : half;
    if (early < date) return { date: early, step, afterLesson: null, open: m.open.n };
  }
  return { date, step, afterLesson: null };
}

export function dueOn(
  m: TopicModel,
  lesson: ISODate | null,
  date: ISODate,
  cfg: ReviewConfig = STANDARD,
  exam: ISODate | null = null,
): DueReview | null {
  const n = nextDue(m, recentLesson(lesson, date), cfg, exam);
  if (!n || n.date > date) return null;
  // a lesson today is reviewed tomorrow, not today
  if (n.afterLesson && n.afterLesson >= date) return null;
  return {
    topic: m.id,
    step: n.step,
    overdue: daysBetween(n.date, date),
    afterLesson: n.afterLesson,
    dueDate: n.date,
    ...(n.open ? { open: n.open } : {}),
  };
}

/** Questions for a review: the open wrong answers plus a few unseen, more after a weak score. */
export function reviewSize(m: TopicModel, step: number, keepMark = PASS_MARK): number {
  const base = (step >= 2 ? 10 : 15) + (m.score != null && m.score < keepMark ? 5 : 0);
  const fromWrong = m.wrongOpen > 0 ? Math.min(30, Math.ceil((m.wrongOpen + 5) / 5) * 5) : 0;
  return Math.max(base, fromWrong);
}

export interface ComingReview {
  topic: string;
  subject: (typeof SUBJECTS)[number]['code'];
  title: string;
  /** Step on the ladder, 0-based, and the number of steps. */
  step: number;
  steps: number;
  due: ISODate;
  /** Days past due on `from` (0 when due later). */
  overdue: number;
  lastPct: number | null;
  afterLesson: boolean;
}

/** In the mock weeks and on exam days no reviews are planned: mocks and your wrong answers take their place. */
export const reviewsPaused = (state: PlannerState, date: ISODate): boolean =>
  ['mock', 'eve', 'lba', 'after'].includes(phaseOf(date, state).phase);

/**
 * Reviews coming in the next days if nothing else is practised: due topics per day (overdue ones count on
 * the first day) and the topics in order of their due date. Lessons in the timetable bring their topics in too.
 */
export function reviewForecast(
  state: PlannerState,
  from: ISODate,
  days = 7,
): { days: { date: ISODate; topics: number }[]; topics: ComingReview[] } {
  const cfg = reviewConfig(state.settings);
  // what was practised today counts: a topic done today is not due today
  const model = buildModel(state, addDays(from, 1));
  const last = addDays(from, days - 1);
  const taught = taughtTopics(state, addDays(last, -1));
  const closed = notHadYet(state, from);
  const topics: ComingReview[] = [];
  for (const s of SUBJECTS) {
    const exam = nextExamFor(state, s.code, from)?.date ?? null;
    for (const t of s.topics) {
      const m = model.topics[t.id];
      if (!m || closed.has(t.id)) continue;
      // lessons of the last days before `from` and in the coming days; older ones no longer call for a review
      const lesson = taught.get(t.id) ?? null;
      const n = nextDue(m, lesson && lesson >= addDays(from, -AFTER_LESSON_DAYS) ? lesson : null, cfg, exam);
      if (!n || n.date > last) continue;
      const scored = m.practices.filter((p) => p.pct != null).at(-1);
      topics.push({
        topic: t.id,
        subject: s.code,
        title: SUBJECT[s.code].topics.find((x) => x.id === t.id)?.title ?? t.id,
        step: n.step,
        steps: cfg.intervals.length,
        due: n.date,
        overdue: Math.max(0, daysBetween(n.date, from)),
        lastPct: scored ? Math.round(scored.pct!) : null,
        afterLesson: !!n.afterLesson,
      });
    }
  }
  topics.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.topic < b.topic ? -1 : a.topic > b.topic ? 1 : 0));
  const out = Array.from({ length: days }, (_, i) => ({ date: addDays(from, i), topics: 0 }));
  for (const t of topics) out[Math.max(0, daysBetween(from, t.due))].topics++;
  return { days: out, topics };
}
