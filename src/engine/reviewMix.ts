/**
 * Which tests a review is made of, and how many questions each gets, from what is really there that day.
 *
 * - Questions right only once since they were wrong are asked again when their gap is over (openQuestions.ts), not the day
 *   after: recall practised again just before it fades holds longest, and right on a second day is what makes them safe.
 *   Shortly before an exam all of them come.
 * - Wrong answers: when there are a few; one or two are not worth a test and come with the next review.
 * - New questions fill up what is left. With none left in the topics, the ones you had before come again.
 *
 * What is due and what is wrong share the set by their numbers, what is due at most half of it. A test with nothing in it
 * is not planned. Pure.
 */
import { daysBetween } from '../domain/dates';
import { SUBJECT } from '../domain/syllabus';
import type { ISODate, PlannerState, Settings, Task } from '../domain/types';
import { bookmarkName } from './bookmarks';
import { LIGHT, stepsFor } from './clickpath';
import { buildModel, type Model } from './model';
import { nextExamFor } from './phases';
import { roundsOf } from './rounds';

/** This many days before the subject's next exam every question right only once is due. */
const EXAM_NEAR = 10;

type Set = Omit<Task, 'id'> & { id?: string };

function mixFor(t: Set, state: PlannerState, date: ISODate, model: Model): Task['mix'] {
  const review = t.mode === 'review' || t.mode === 'afterLesson';
  if (t.bank !== 'atplq' || !(review || t.mode === 'wrong') || t.reason.endsWith(LIGHT)) return undefined;
  const ids = t.topics.length ? t.topics : SUBJECT[t.subject].topics.map((x) => x.id);
  const exam = nextExamFor(state, t.subject, date)?.date;
  const near = !!exam && daysBetween(date, exam) <= EXAM_NEAR;
  let [due, wrong, left] = [0, 0, 0];
  for (const id of ids) {
    const m = model.topics[id];
    if (!m) continue;
    if (m.open && (near || m.open.again <= date)) due += m.open.n;
    // the bank's own number, unless you practised since it was read
    const own = state.bankStats.atplq?.[id];
    wrong += own?.wrongOpen != null && (!m.lastPractice || own.updatedAt.slice(0, 10) >= m.lastPractice) ? own.wrongOpen : m.wrongOpen;
    left += Math.max(0, m.total - m.seen);
  }
  const { settings } = state;
  // bookmarks you set by hand are not counted: then they are offered every time
  const marks = !bookmarkName(settings, 'later') || roundsOf(t) ? 0 : byHand(settings) ? (review ? null : 0) : due;
  return { due: marks, wrong: Math.round(wrong), left: Math.round(left) };
}
const byHand = (s: Settings) => !s.autoBookmark;

/** The set with its mix and the steps that follow from it. */
export function withMix<T extends Set>(t: T, state: PlannerState, date: ISODate, model?: Model): T {
  const mix = t.bank === 'atplq' ? mixFor(t, state, date, model ?? buildModel(state, date)) : undefined;
  if (!mix) return t;
  const next = { ...t, mix };
  return { ...next, steps: stepsFor(next, state.settings) };
}

/** Why the set has these tests, in a sentence; empty when it does not say more than the steps. */
export function mixWhy(t: Pick<Task, 'mix' | 'mode'>, parts: { part: number; n: number }[]): string {
  if (!t.mix || t.mode === 'wrong') return '';
  const has = (p: number) => parts.find((x) => x.part === p);
  const { due, wrong } = t.mix;
  return [
    has(0) && due ? `${due} questions you had right only once are due again` : '',
    has(1)
      ? `about ${wrong} wrong answers are open`
      : wrong
        ? `only ${wrong} wrong, which wait for the next review`
        : 'no wrong answers are open',
    has(2) ? 'new questions fill it up' : has(3) ? 'no new ones are left, so questions you had before come again' : '',
  ]
    .filter(Boolean)
    .join('; ');
}
