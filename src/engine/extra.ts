import { daysBetween } from '../domain/dates';
import { SAFE_MARK, SUBJECT } from '../domain/syllabus';
import type { ISODate, PlannerState, ResultLog, SubjectCode, Task } from '../domain/types';
import { stepsFor } from './clickpath';
import { restingSubjects, weakTopics, wrongTopics } from './insights';
import { hadSoFar, nextExamFor, setSubtopics } from './phases';
import { minutesFor } from './planner';

/** A set to do on top of a finished day, and why it is suggested. */
export interface ExtraSet {
  task: Task;
  why: string;
}

export const EXTRA_PREFIX = 'extra-';
const WEAK_SET = 20;
/** An extra set is a short one: a bigger set is cut to this. */
export const EXTRA_MAX = 30;
/** From this hour on, extra sets are short ones. */
export const LATE_HOUR = 21;
const LATE_MAX = 15;
/** At most this many extra sets in one subject. */
const PER_SUBJECT = 2;
/** An exam this close lifts the sets of its subjects. */
const EXAM_DAYS = 21;

const idOf = (date: ISODate, t: Omit<Task, 'id' | 'steps'>) =>
  `${EXTRA_PREFIX}${date}-${t.bank}-${t.subject}-${t.mode}-${t.topics.join('+')}`;

/** Extra sets already done that day, rebuilt from their results. */
export function doneExtras(logs: ResultLog[], date: ISODate): Task[] {
  // a set done as two tests has two results
  const sets = new Map<string, ResultLog[]>();
  for (const l of logs) if (l.date === date && l.taskId?.startsWith(EXTRA_PREFIX)) sets.set(l.taskId, [...(sets.get(l.taskId) ?? []), l]);
  return [...sets.values()].map(([l, ...more]) => ({
    id: l.taskId!,
    bank: l.bank,
    subject: l.subject,
    mode: l.mode,
    topics: l.topics,
    questions: [l, ...more].reduce((a, x) => a + x.questions, 0),
    minutes: [l, ...more].reduce((a, x) => a + (x.minutes ?? 0), 0),
    reason: 'Extra set',
    steps: [],
  }));
}

type Candidate = { set: Omit<Task, 'id'>; why: string; score: number; skipPlanned: boolean };

/** Today's weakest result (below the safe mark, with a few wrong answers): its misses are worth redoing tonight. */
function todaysMiss(logs: ResultLog[], date: ISODate): ResultLog | undefined {
  return logs
    .filter((l) => l.date === date && l.mode !== 'preview' && l.mode !== 'mock' && l.pct != null && l.pct < SAFE_MARK && l.topics.length)
    .filter((l) => Math.round((l.questions * (100 - l.pct!)) / 100) >= 3)
    .sort((a, b) => a.pct! - b.pct! || b.questions - a.questions)[0];
}

const cut = (t: Omit<Task, 'id'>, max: number, state: PlannerState): Omit<Task, 'id'> => {
  if (t.questions <= max) return t;
  const c = { ...t, questions: max, minutes: Math.round((t.minutes * max) / Math.max(1, t.questions)) };
  return { ...c, steps: stepsFor(c, state.settings) };
};

/**
 * Up to `n` smart sets for when you want to do more than the plan. Each idea gets a score and a reason:
 * - today's misses, while they are fresh: a topic scored below the safe mark today, its wrong answers;
 * - open wrong answers elsewhere, your weakest topics, a finished subject resting for weeks;
 * - tomorrow's first set ahead of time (the plan already weighs exams and gaps).
 * Subjects with an exam in the next three weeks score higher. One set per topic, at most two per subject,
 * none in a topic of an extra set done (`done`). Wrong-answer, weak and resting sets leave today's planned
 * topics (`today`) out: those were practised already. After LATE_HOUR the sets are short. If nothing comes
 * up, more new questions where today's last set was. Ids are fixed per day and set. Pure.
 */
export function extraSets(state: PlannerState, date: ISODate, today: Task[], done: Task[], tomorrow: Task[], n = 3, hour = 12): ExtraSet[] {
  const max = hour >= LATE_HOUR ? LATE_MAX : EXTRA_MAX;
  const examBoost = (code: SubjectCode) => {
    const e = nextExamFor(state, code, date);
    const d = e ? daysBetween(date, e.date) : Infinity;
    return d <= EXAM_DAYS ? { score: 30 * (1 - Math.max(0, d) / EXAM_DAYS), name: e!.name, days: Math.max(0, d) } : null;
  };
  const withExam = (code: SubjectCode, why: string) => {
    const b = examBoost(code);
    return b ? `${why} ${b.name} is ${b.days === 0 ? 'today' : b.days === 1 ? 'tomorrow' : `in ${b.days} days`}.` : why;
  };
  const cands: Candidate[] = [];
  const push = (set: Omit<Task, 'id'>, why: string, base: number, skipPlanned = true) =>
    cands.push({ set, why: withExam(set.subject, why), score: base + (examBoost(set.subject)?.score ?? 0), skipPlanned });

  // today's misses, while fresh
  const miss = todaysMiss(state.logs, date);
  if (miss) {
    const wrong = Math.round((miss.questions * (100 - miss.pct!)) / 100);
    const q = Math.min(EXTRA_MAX, wrong);
    const set = {
      bank: miss.bank,
      subject: miss.subject,
      mode: 'wrong' as const,
      topics: miss.topics,
      questions: q,
      minutes: minutesFor(state, { ...miss, mode: 'wrong', questions: q }),
      reason: `${miss.pct}\u00a0% today`,
    };
    push(
      { ...set, steps: stepsFor(set, state.settings, wrong) },
      `${miss.pct}\u00a0% here today: redo the ${wrong} you missed while they are fresh.`,
      70 + (SAFE_MARK - miss.pct!),
      false,
    );
  }

  const first = tomorrow.find((t) => t.mode !== 'mock' && t.mode !== 'preview' && t.mode !== 'last100');
  if (first) {
    const { id: _id, ...rest } = first;
    push(rest, 'Tomorrow’s first set, done today: tomorrow’s plan adjusts.', 50, false);
  }

  for (const w of wrongTopics(state, date, 4))
    push(w.set, `${w.wrong} wrong answers still open in this topic.`, 45 + Math.min(25, w.wrong / 2));

  for (const w of weakTopics(state, 4, undefined, date)) {
    const base = {
      bank: 'atplq' as const,
      subject: w.subject,
      mode: 'review' as const,
      topics: [w.id],
      questions: WEAK_SET,
      minutes: minutesFor(state, { bank: 'atplq', subject: w.subject, mode: 'review', topics: [w.id], questions: WEAK_SET }),
      reason: `Weak topic: ${w.score}\u00a0% recently`,
    };
    push(
      { ...base, steps: stepsFor(base, state.settings) },
      `One of your weakest topics: ${w.score}\u00a0% recently.`,
      40 + (SAFE_MARK - w.score) / 2,
    );
  }

  for (const r of restingSubjects(state, date, [...new Set(today.map((t) => t.subject))]).slice(0, 2))
    push(r.set, `${SUBJECT[r.subject].name} has rested ${r.days} days: a short review keeps it fresh.`, 35 + Math.min(25, r.days / 2));

  const out: ExtraSet[] = [];
  const had = hadSoFar(state, date);
  // topics of extra sets done, and those you have not had in class yet
  const taken = new Set([...done.flatMap((t) => t.topics), ...had.closed]);
  const planned = new Set(today.flatMap((t) => t.topics));
  const perSubject = new Map<SubjectCode, number>();
  for (const t of done) perSubject.set(t.subject, (perSubject.get(t.subject) ?? 0) + 1);
  const add = (c: Omit<Candidate, 'score'>, capped = true) => {
    const t = c.set;
    if (out.length >= n || !t.topics.length) return;
    if (t.topics.some((x) => taken.has(x) || (c.skipPlanned && planned.has(x)))) return;
    if (capped && (perSubject.get(t.subject) ?? 0) >= PER_SUBJECT) return;
    t.topics.forEach((x) => taken.add(x));
    perSubject.set(t.subject, (perSubject.get(t.subject) ?? 0) + 1);
    const subtopics = setSubtopics(t, had);
    const named = subtopics === t.subtopics ? t : { ...t, subtopics };
    const set = cut(named === t ? t : { ...named, steps: stepsFor(named, state.settings) }, max, state);
    out.push({ task: { ...set, id: idOf(date, set) }, why: c.why });
  };
  const ranked = cands.sort((a, b) => b.score - a.score);
  for (const c of ranked) add(c);
  // places left: the next best ideas, even in a subject that has two already
  for (const c of ranked) add(c, false);

  // nothing else came up: more new questions where today's last set was
  const last = [...today].reverse().find((t) => t.mode !== 'mock' && t.mode !== 'preview' && t.mode !== 'last100' && t.topics.length);
  if (!out.length && last) {
    const more = {
      bank: last.bank,
      subject: last.subject,
      mode: 'unseen' as const,
      topics: last.topics,
      questions: WEAK_SET,
      minutes: minutesFor(state, { ...last, subtopics: undefined, mode: 'unseen', questions: WEAK_SET }),
      reason: 'More new questions',
    };
    add(
      { set: { ...more, steps: stepsFor(more, state.settings) }, why: 'More new questions where you are now.', skipPlanned: false },
      false,
    );
  }
  return out;
}
