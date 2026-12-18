import type { ISODate, PlannerState, ResultLog, Task } from '../domain/types';
import { stepsFor } from './clickpath';
import { weakTopics, wrongTopics } from './insights';
import { minutesPerQuestion } from './planner';

/** A set to do on top of a finished day, and why it is suggested. */
export interface ExtraSet {
  task: Task;
  why: string;
}

export const EXTRA_PREFIX = 'extra-';
const WEAK_SET = 20;
/** An extra set is a short one: a bigger set of tomorrow's is cut to this. */
export const EXTRA_MAX = 30;

const idOf = (date: ISODate, t: Omit<Task, 'id' | 'steps'>) =>
  `${EXTRA_PREFIX}${date}-${t.bank}-${t.subject}-${t.mode}-${t.topics.join('+')}`;

/** Extra sets already done that day, rebuilt from their results. */
export function doneExtras(logs: ResultLog[], date: ISODate): Task[] {
  return logs
    .filter((l) => l.date === date && l.taskId?.startsWith(EXTRA_PREFIX))
    .map((l) => ({
      id: l.taskId!,
      bank: l.bank,
      subject: l.subject,
      mode: l.mode,
      topics: l.topics,
      questions: l.questions,
      minutes: l.minutes ?? 0,
      reason: 'Extra set',
      steps: [],
    }));
}

/**
 * Up to `n` sets for when the day's plan is done and you want to keep going: tomorrow's first set ahead of
 * time, the topic with the most open wrong answers, and your weakest topic; if none of those, more new
 * questions where today's sets were. One set per topic. `today`: the day's planned sets, whose topics the
 * wrong-answer and weak-topic sets leave out (tomorrow often goes on where today stopped, so its set stays);
 * `done`: extra sets already done that day, whose topics are left out of all. Ids are fixed per day and set.
 */
export function extraSets(state: PlannerState, date: ISODate, today: Task[], done: Task[], tomorrow: Task[], n = 3): ExtraSet[] {
  const out: ExtraSet[] = [];
  const taken = new Set(done.flatMap((t) => t.topics));
  const planned = new Set(today.flatMap((t) => t.topics));
  const add = (t: Omit<Task, 'id'>, why: string, skipPlanned = true) => {
    if (out.length >= n || !t.topics.length || t.topics.some((x) => taken.has(x) || (skipPlanned && planned.has(x)))) return;
    t.topics.forEach((x) => taken.add(x));
    out.push({ task: { ...t, id: idOf(date, t) }, why });
  };

  const first = tomorrow.find((t) => t.mode !== 'mock' && t.mode !== 'preview' && t.mode !== 'last100');
  if (first) {
    const { id: _id, steps: _steps, ...rest } = first;
    const questions = Math.min(EXTRA_MAX, rest.questions);
    const cut = { ...rest, questions, minutes: Math.round((rest.minutes * questions) / Math.max(1, rest.questions)) };
    add(
      { ...cut, steps: questions < rest.questions ? stepsFor(cut, state.settings) : first.steps },
      'Tomorrow’s first set, done today: tomorrow’s plan adjusts.',
      false,
    );
  }

  for (const w of wrongTopics(state, date, 3)) add(w.set, `${w.wrong} wrong answers still open in this topic.`);

  for (const w of weakTopics(state, 3)) {
    const base = {
      bank: 'atplq' as const,
      subject: w.subject,
      mode: 'review' as const,
      topics: [w.id],
      questions: WEAK_SET,
      minutes: Math.round(WEAK_SET * minutesPerQuestion(state, w.subject, 'atplq')),
      reason: `Weak topic: ${w.score}% recently`,
    };
    add({ ...base, steps: stepsFor(base, state.settings) }, `One of your weakest topics: ${w.score}% recently.`);
  }

  // nothing else to suggest: more new questions where today's last set was
  const last = [...today].reverse().find((t) => t.mode !== 'mock' && t.mode !== 'preview' && t.mode !== 'last100' && t.topics.length);
  if (!out.length && last) {
    const more = {
      bank: last.bank,
      subject: last.subject,
      mode: 'unseen' as const,
      topics: last.topics,
      questions: WEAK_SET,
      minutes: Math.round(WEAK_SET * minutesPerQuestion(state, last.subject, last.bank)),
      reason: 'More new questions',
    };
    add({ ...more, steps: stepsFor(more, state.settings) }, 'More new questions where you are now.', false);
  }
  return out;
}
