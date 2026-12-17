/**
 * The daily plan: which bank, subject, topic, mode and how many questions, sized to the
 * minutes the day has. Pure: planDay(date, state) depends only on its arguments.
 */
import { addDays, daysBetween, eachDay, fmtDate, fmtMinutes } from '../domain/dates';
import { PASS_MARK, SAFE_MARK, SUBJECT, SUBJECTS, examMinutesPerQuestion, topicById } from '../domain/syllabus';
import type { Bank, DayPlan, Exam, ISODate, Mode, PlanChange, PlannerState, ResultLog, SubjectCode, Task } from '../domain/types';
import { reviewConfig } from '../domain/defaults';
import { stepsFor } from './clickpath';
import { buildModel, coverageOf, subjectTotalOf, unseenLeft, type Model, type TopicModel } from './model';
import {
  dayTypeOf,
  examBoost,
  ptBlocks,
  lbaExams,
  lbaWindow,
  blockDone,
  isLesson,
  lessonTopicsOn,
  minutesAvailable,
  mockStart,
  nextExamFor,
  phaseOf,
  progressTests,
  subjectStatusOn,
  taughtTopics,
} from './phases';
import { dueOn, reviewSize, type DueReview } from './review';
import { DAY_PARTS, DAY_PART_LABEL, WEEKDAY, learnSwitches, learnedPace, logHabits, weekdayShare, type DayPart } from './habits';

const down5 = (x: number) => Math.floor(x / 5) * 5;
const weakFactor = (score: number | null) =>
  score == null ? 1.15 : score < 70 ? 1.8 : score < PASS_MARK ? 1.6 : score < SAFE_MARK ? 1.25 : score < 92 ? 1 : 0.75;

/** Measured speed: minutes needed relative to exam time per question, from saved ATPLQ sets with minutes. */
export function measuredSpeed(state: PlannerState): { factor: number; sets: number } | null {
  const rs = state.logs
    .filter((l) => l.bank === 'atplq' && l.minutes && l.questions >= 5 && l.mode !== 'mock')
    .slice(-20)
    .map((l) => l.minutes! / (l.questions * examMinutesPerQuestion(l.subject)))
    .filter((r) => r > 0.3 && r < 4)
    .sort((a, b) => a - b);
  if (rs.length < 3) return null;
  return { factor: Math.max(0.4, Math.min(3, rs[Math.floor(rs.length / 2)])), sets: rs.length };
}

export const speedFactor = (state: PlannerState) =>
  (state.settings.useMeasuredSpeed && measuredSpeed(state)?.factor) || state.settings.speed || 1;
/** Minutes per question: your learned pace in the subject (and bank) when that is on, else your speed setting. */
export const minutesPerQuestion = (state: PlannerState, code: SubjectCode, bank?: Bank) =>
  examMinutesPerQuestion(code) * ((learnSwitches(state).pace && learnedPace(state, code, bank)) || speedFactor(state));

/** Topics open for unseen questions on a date. */
export function availableTopics(state: PlannerState, code: SubjectCode, date: ISODate, phase = phaseOf(date, state).phase): string[] {
  const all = SUBJECT[code].topics.map((t) => t.id);
  if (phase === 'sprint' || phase === 'mock' || phase === 'eve' || phase === 'lba') return all;
  const st = subjectStatusOn(state, code, date);
  if (st === 'finished') return all;
  if (st === 'notStarted') return [];
  // in class: the topics you set for the lessons so far, and all of them once the block is over
  if (blockDone(state, code, date)) return all;
  const taught = taughtTopics(state, date);
  return all.filter((t) => taught.has(t));
}

/** Weighted study days from a date up to (not including) a date: PT days count 0, prep days partly. */
function studyDays(state: PlannerState, from: ISODate, until: ISODate, cache: Map<string, number>): number {
  const key = from + until;
  if (cache.has(key)) return cache.get(key)!;
  let n = 0;
  for (const d of eachDay(from, addDays(until, -1))) {
    const info = phaseOf(d, state);
    const m = minutesAvailable(d, state, info);
    if (m <= 0) continue;
    n += (info.phase === 'ptPrep' ? 1 - state.settings.ptPrepShare : 1) * Math.min(1.5, m / Math.max(1, state.settings.dayProfiles.school));
  }
  cache.set(key, n);
  return n;
}

interface Ctx {
  state: PlannerState;
  date: ISODate;
  atplq: Model;
  freetas: Model;
  tasks: Task[];
  notes: string[];
  budget: number;
  daysCache: Map<string, number>;
  /** how many lesson sets on FreeTAS stand at the top of the list */
  front?: number;
}

function addTask(ctx: Ctx, t: Omit<Task, 'id' | 'steps' | 'minutes'> & { minutes?: number }, wrongEstimate = 0, least = 5): Task | null {
  if (t.questions < least) return null;
  const minutes = t.minutes ?? Math.round(t.questions * minutesPerQuestion(ctx.state, t.subject, t.bank));
  // the same set twice (a second pass on the same topic) becomes one bigger set
  const same = ctx.tasks.find(
    (x) => x.bank === t.bank && x.subject === t.subject && x.mode === t.mode && x.mode !== 'mock' && x.topics.join() === t.topics.join(),
  );
  if (same) {
    same.questions += t.questions;
    same.minutes += minutes;
    same.subtopics = [...new Set([...(same.subtopics ?? []), ...(t.subtopics ?? [])])];
    same.steps = stepsFor(same, ctx.state.settings, wrongEstimate);
    ctx.budget -= minutes;
    return same;
  }
  const task: Task = {
    ...t,
    minutes,
    id: `t${ctx.tasks.length + 1}`,
    steps: stepsFor({ ...t, minutes }, ctx.state.settings, wrongEstimate),
  };
  ctx.tasks.push(task);
  ctx.budget -= minutes;
  return task;
}

/**
 * The school's own questions (FreeTAS) on a recent lesson come first in the day, before any ATPLQ set:
 * they follow the lesson most closely. Returns the task, moved up behind the other lesson sets.
 */
function lessonTas(ctx: Ctx, t: Omit<Task, 'id' | 'steps' | 'minutes' | 'bank'>, wrongEstimate = 0, least = 5): Task | null {
  // a FreeTAS set on the topic is already planned (PT prep days plan FreeTAS reviews first)
  if (ctx.tasks.some((x) => x.bank === 'freetas' && x.topics.includes(t.topics[0]))) return null;
  const task = addTask(ctx, { ...t, bank: 'freetas' }, wrongEstimate, least);
  if (!task) return null;
  const at = ctx.tasks.indexOf(task);
  const front = ctx.front ?? 0;
  if (at >= front) {
    ctx.tasks.splice(at, 1);
    ctx.tasks.splice(front, 0, task);
    ctx.front = front + 1;
  }
  return task;
}

/** The questions of a topic's FreeTAS pool not answered yet. */
const poolLeft = (ctx: Ctx, topic: string) => {
  const m = ctx.freetas.topics[topic];
  return m ? Math.round(unseenLeft(m)) : 0;
};

const qForMinutes = (ctx: Ctx, code: SubjectCode, minutes: number) => down5(minutes / minutesPerQuestion(ctx.state, code));
const label = (id: string) => topicById(id)?.topic.id ?? id;

/* ---------- reviews ---------- */

function reviewsFor(ctx: Ctx, cap: number, bank: Bank = 'atplq', subjects?: SubjectCode[]) {
  const { state, date } = ctx;
  const model = bank === 'atplq' ? ctx.atplq : ctx.freetas;
  const taught = taughtTopics(state, addDays(date, -1));
  const due: (DueReview & { m: TopicModel; prio: number })[] = [];
  const phase = phaseOf(date, state).phase;
  const cfg = reviewConfig(state.settings);
  const boosts = new Map(SUBJECTS.map((x) => [x.code, examBoost(state, x.code, date)?.factor ?? 1]));
  for (const s of SUBJECTS) {
    if (subjects && !subjects.includes(s.code)) continue;
    const exam = nextExamFor(state, s.code, date)?.date ?? null;
    const avail = new Set(availableTopics(state, s.code, date, phase));
    for (const t of s.topics) {
      const m = model.topics[t.id];
      const lesson = taught.get(t.id) ?? null;
      if (!avail.has(t.id) && !m.lastPractice) continue;
      const d = dueOn(m, lesson, date, cfg, exam);
      if (!d) continue;
      const prio =
        (Math.min(d.overdue, 14) + 1 + (d.afterLesson ? 6 : 0) + Math.min(m.wrongOpen, 40) / 8) *
        Math.sqrt(t.weight / s.examQuestions) *
        weakFactor(m.score) *
        (boosts.get(s.code) ?? 1);
      due.push({ ...d, m, prio });
    }
  }
  due.sort((a, b) => b.prio - a.prio);
  let left = cap;
  const groups = new Map<string, { code: SubjectCode; mode: Mode; items: { d: DueReview; m: TopicModel; n: number }[] }>();
  for (const d of due) {
    if (left < 10 || groups.size >= 5) break;
    const mode: Mode = d.afterLesson ? 'afterLesson' : 'review';
    const key = d.m.subject + mode;
    const g = groups.get(key) ?? { code: d.m.subject, mode, items: [] };
    if (g.items.length >= 3) continue;
    const per = minutesPerQuestion(state, d.m.subject);
    const n = Math.min(reviewSize(d.m, d.step, cfg.keepMark), down5(left / per));
    if (n < 5) continue;
    g.items.push({ d, m: d.m, n });
    groups.set(key, g);
    left -= n * per;
  }
  for (const g of groups.values()) {
    const n = g.items.reduce((a, x) => a + x.n, 0);
    const wrong = g.items.reduce((a, x) => a + Math.min(x.n, x.m.wrongOpen), 0);
    const set = g.items.filter((x) => x.n >= 5);
    const why = set.map(({ d, m }) => {
      if (d.afterLesson) return `${label(m.id)}: lesson on ${fmtDate(d.afterLesson)}`;
      const last = m.practices.filter((p) => p.pct != null).at(-1);
      return `${label(m.id)}: ${last ? `${Math.round(last.pct!)} % last time` : 'practised before'}, review ${d.step + 1} of ${cfg.intervals.length}${d.overdue ? `, ${d.overdue} day${d.overdue > 1 ? 's' : ''} overdue` : ''}`;
    });
    if (n < 5) continue;
    addTask(
      ctx,
      {
        bank,
        subject: g.code,
        mode: g.mode,
        topics: set.map((x) => x.m.id),
        questions: n,
        reason:
          (g.mode === 'afterLesson'
            ? 'The day after a lesson is the best moment to fix it. '
            : `Spaced repetition: each review comes a little later while you stay at ${cfg.keepMark} % or more. `) +
          why.join('; ') +
          '.',
      },
      wrong,
    );
  }
}

/* ---------- unseen questions ---------- */

/**
 * How much a subject needs unseen questions today. `rank` decides which subjects get questions:
 * the share still unseen, weak scores, days since the last practice and how close its next exam is,
 * so subjects rotate and none goes cold. `pace` (questions left per study day) splits the minutes.
 */
function urgencyOf(ctx: Ctx, code: SubjectCode, topics: string[], bank: Bank): { rank: number; pace: number } {
  const { state, date } = ctx;
  const model = bank === 'atplq' ? ctx.atplq : ctx.freetas;
  const target = state.settings.coverageTarget;
  const total = topics.reduce((a, t) => a + model.topics[t].total * target, 0);
  const left = topics.reduce((a, t) => a + Math.max(0, model.topics[t].total * target - model.topics[t].seen), 0);
  if (left < 3) return { rank: 0, pace: 0 };
  const exam = nextExamFor(state, code, date);
  let until = exam ? (exam.kind === 'lba' ? (mockStart(state) ?? exam.date) : exam.date) : (mockStart(state) ?? addDays(date, 120));
  if (until <= date) until = exam?.date && exam.date > date ? exam.date : addDays(date, 7);
  const days = Math.max(1, studyDays(state, date, until, ctx.daysCache));
  const sm = model.subjects[code];
  const stale = 1 + Math.min(Math.max(sm.lastPractice ? daysBetween(sm.lastPractice, date) : 21, 0), 21) / 7;
  const near = 1 + 20 / Math.max(5, days) + (exam?.kind === 'pt' ? 0.3 : 0);
  const pt = focusPT(state, date);
  // the boost grows as the test comes closer, so other subjects don't go cold weeks before it
  const focus = pt?.subjects.includes(code)
    ? 1 + (PT_FOCUS_BOOST - 1) * (1 - daysBetween(date, pt.date) / ((state.settings.ptFocusDays ?? 21) + 1))
    : 1;
  // a subject you scored under the pass mark in an exam comes up more often for a while
  const weakExam = examBoost(state, code, date)?.factor ?? 1;
  return {
    rank: (left / Math.max(1, total)) * Math.sqrt(weakFactor(sm.score)) * stale * near * focus * weakExam,
    // and gets a bigger share of the minutes: its pace counts as if more were left
    pace: (left / days) * weakExam ** 2,
  };
}

/** Extra weight for the subjects of a progress test in the weeks before it. */
export const PT_FOCUS_BOOST = 1.8;

/** The next progress test whose focus window (settings.ptFocusDays, default 21) includes the date. */
export function focusPT(state: PlannerState, date: ISODate) {
  const days = state.settings.ptFocusDays ?? 21;
  return progressTests(state).find((e) => e.date > date && daysBetween(date, e.date) <= days) ?? null;
}

/** Topics in the order unseen questions should go: least covered first, unstarted before started. */
function topicOrder(model: Model, topics: string[]): string[] {
  return topics
    .filter((t) => unseenLeft(model.topics[t]) >= 3)
    .sort((a, b) => {
      const A = model.topics[a],
        B = model.topics[b];
      const sa = (1 - coverageOf(A)) ** 2 * (A.seen > 0 ? 1 : 1.6) * Math.sqrt(weakFactor(A.score));
      const sb = (1 - coverageOf(B)) ** 2 * (B.seen > 0 ? 1 : 1.6) * Math.sqrt(weakFactor(B.score));
      return sb - sa || topicById(b)!.topic.weight - topicById(a)!.topic.weight;
    });
}

/** Subtopics in syllabus order with unseen questions left, up to n questions. */
function subtopicsFor(m: TopicModel, n: number): string[] {
  const out: string[] = [];
  let left = n;
  for (const [id, total] of Object.entries(m.subTotal)) {
    if (left <= 0) break;
    const room = Math.floor(total - (m.subSeen[id] ?? 0));
    if (room < 1) continue;
    out.push(id);
    left -= room;
  }
  return out;
}

function unseenFor(ctx: Ctx, minutes: number, bank: Bank = 'atplq', only?: SubjectCode[]) {
  const { state, date } = ctx;
  const model = bank === 'atplq' ? ctx.atplq : ctx.freetas;
  const phase = phaseOf(date, state).phase;
  const cands = SUBJECTS.filter((s) => !only || only.includes(s.code))
    .map((s) => {
      const topics = availableTopics(state, s.code, date, phase);
      return { code: s.code, topics, ...urgencyOf(ctx, s.code, topics, bank) };
    })
    .filter((c) => c.topics.length && c.rank > 0)
    .sort((a, b) => b.rank - a.rank);
  if (!cands.length) return 0;
  const k = Math.min(cands.length, minutes >= 120 ? 3 : minutes >= 50 ? 2 : 1);
  const picks = cands.slice(0, k);
  const U = picks.reduce((a, c) => a + Math.sqrt(c.pace), 0);
  let used = 0;
  for (const [i, c] of picks.entries()) {
    const share = i === picks.length - 1 ? minutes - used : (minutes * Math.sqrt(c.pace)) / U;
    let q = qForMinutes(ctx, c.code, share);
    if (q < 10) continue;
    for (const t of topicOrder(model, c.topics)) {
      if (q < 5) break;
      const m = model.topics[t];
      const n = Math.min(q, 50, Math.max(5, down5(unseenLeft(m))));
      if (n < 5) continue;
      const cov = Math.round(coverageOf(m) * 100);
      const exam = nextExamFor(state, c.code, date);
      const task = addTask(ctx, {
        bank,
        subject: c.code,
        mode: 'unseen',
        topics: [t],
        subtopics: bank === 'atplq' ? subtopicsFor(m, n) : undefined,
        questions: n,
        reason: `${cov ? `${cov} % of this topic seen so far` : 'Not started yet'}${exam ? `; ${exam.name} on ${fmtDate(exam.date)}` : ''}${m.score != null && m.score < PASS_MARK ? `; recent score ${Math.round(m.score)} %, read every explanation` : ''}.`,
      });
      if (task) {
        q -= n;
        used += task.minutes;
      }
    }
  }
  return used;
}

function mixedFill(ctx: Ctx, bank: Bank = 'atplq') {
  if (ctx.budget < 15) return;
  const { state, date } = ctx;
  const model = bank === 'atplq' ? ctx.atplq : ctx.freetas;
  const phase = phaseOf(date, state).phase;
  const c = SUBJECTS.map((s) => s.code)
    .filter((code) => availableTopics(state, code, date, phase).length)
    .sort((a, b) => (model.subjects[a].score ?? 101) - (model.subjects[b].score ?? 101))[0];
  if (!c) return;
  const all = availableTopics(state, c, date, phase);
  const q = qForMinutes(ctx, c, ctx.budget);
  if (q < 10) return;
  addTask(ctx, {
    bank,
    subject: c,
    mode: 'mixed',
    topics: all.length === SUBJECT[c].topics.length ? [] : all,
    questions: q,
    reason: 'Everything you can do here is seen: mixed questions keep it fresh until the next lessons.',
  });
}

/* ---------- the course: today's lessons and tomorrow's ---------- */

/** Unseen questions on the topics taught today, while the lesson is fresh. Uses up to `share` of the budget. */
function lessonItems(ctx: Ctx) {
  const { state, date } = ctx;
  const phase = phaseOf(date, state).phase;
  return lessonTopicsOn(state, date).filter(({ entry, topic }) =>
    entry.subject ? availableTopics(state, entry.subject, date, phase).includes(topic) : false,
  );
}

/** How far back a lesson's FreeTAS pool is still carried over, in days. */
export const POOL_DAYS = 14;

/** Unseen questions of a topic's FreeTAS pool, or of some of its subtopics. */
function poolOf(ctx: Ctx, topic: string, subs?: string[]): number {
  const m = ctx.freetas.topics[topic];
  if (!m) return 0;
  if (!subs?.length) return poolLeft(ctx, topic);
  return Math.round(subs.reduce((a, id) => a + Math.max(0, (m.subTotal[id] ?? 0) - (m.subSeen[id] ?? 0)), 0));
}

/** Subtopics you set for a topic in the lessons since `from`; undefined when a lesson took the whole topic. */
function lessonSubs(ctx: Ctx, topic: string, from: ISODate): string[] | undefined {
  const out = new Set<string>();
  for (const e of ctx.state.timetable) {
    if (!isLesson(e) || e.date < from || e.date > ctx.date || !e.topics?.includes(topic)) continue;
    const subs = (e.subtopics ?? []).filter((x) => x.startsWith(topic + '-'));
    if (!subs.length) return undefined;
    subs.forEach((x) => out.add(x));
  }
  return out.size ? [...out] : undefined;
}

/**
 * The school's FreeTAS questions, before everything else, out of at most `share` of the day (`carried`
 * for older lessons), so some time stays for ATPLQ and the reviews; what does not fit comes first in the
 * next days:
 * 1. the whole pool on today's lessons whose topics (or subtopics) you set;
 * 2. a subject whose block before its progress test is over: the whole subject, until the test;
 * 3. what is left of the pools of lessons of the last two weeks whose topics you set, oldest first.
 * Topics are never guessed from the lesson order: the planner can't know what a lesson covered.
 */
function lessonPools(ctx: Ctx, share: number, carried: number, only?: SubjectCode[]) {
  const { state, date } = ctx;
  let left = ctx.budget * share;
  let old = ctx.budget * carried;
  const per = (code: SubjectCode) => minutesPerQuestion(state, code);
  const done = new Set<SubjectCode>();
  const add = (t: Omit<Task, 'id' | 'steps' | 'minutes' | 'bank'>, isOld: boolean, wrong = 0, least = 1) => {
    const task = lessonTas(ctx, t, wrong, least);
    if (task) {
      left -= task.minutes;
      if (isOld) old -= task.minutes;
    }
    return task;
  };
  const sized = (pool: number, code: SubjectCode, room: number) => {
    const n = Math.min(pool, Math.floor(room / per(code)));
    // a cut set is worth starting only with a few questions in it
    return n < Math.min(pool, 5) ? 0 : n;
  };
  const what = (n: number, pool: number) =>
    n < pool ? `${n} of the ${pool} questions left; the rest comes first in the next days` : `all ${n} question${n > 1 ? 's' : ''} left`;

  // 1. today's lessons: the whole pool, whatever the time (the first pass right after the lesson)
  let first = 0;
  for (const { topic, entry } of lessonItems(ctx)) {
    const m = ctx.freetas.topics[topic];
    if (!m || (only && !only.includes(m.subject))) continue;
    const subs = lessonSubs(ctx, topic, date);
    const n = poolOf(ctx, topic, subs);
    if (n < 1) continue;
    const t = add(
      {
        subject: m.subject,
        mode: 'unseen',
        topics: [topic],
        subtopics: subs,
        questions: n,
        reason: `Today’s lesson${entry.start ? ` at ${entry.start}` : ''}: FreeTAS first, the school’s whole pool on it (all ${n} question${n > 1 ? 's' : ''} left), then ATPLQ.`,
      },
      false,
    );
    if (t) first += t.minutes;
  }
  if (ctx.budget < 0)
    ctx.notes.push(
      `Today’s lesson pools on FreeTAS take about ${fmtMinutes(first)}, more than your study time: the other sets move to the next days.`,
    );

  // 2. blocks that are over, nearest test first
  const blocks = SUBJECTS.map((s) => ({ code: s.code, b: blockDone(state, s.code, date) }))
    .filter((x): x is { code: SubjectCode; b: { pt: Exam; last: ISODate } } => !!x.b?.pt && (!only || only.includes(x.code)))
    .sort((a, b) => (a.b.pt.date < b.b.pt.date ? -1 : a.b.pt.date > b.b.pt.date ? 1 : 0));
  for (const { code, b } of blocks) {
    done.add(code);
    const planned = ctx.tasks.filter((t) => t.bank === 'freetas' && t.subject === code).reduce((a, t) => a + t.questions, 0);
    const seen = SUBJECT[code].topics.reduce((a, t) => a + (ctx.freetas.topics[t.id]?.seen ?? 0), 0);
    const pool = Math.round(Math.max(0, subjectTotalOf(state, code, 'freetas').v - seen)) - planned;
    if (pool < 1 || ctx.tasks.some((t) => t.bank === 'freetas' && t.subject === code && !t.topics.length)) continue;
    const n = sized(pool, code, left);
    if (!n) continue;
    add(
      {
        subject: code,
        mode: 'unseen',
        topics: [],
        questions: n,
        more: pool - n || undefined,
        reason: `Your ${SUBJECT[code].short} block for ${b.pt.name} (${fmtDate(b.pt.date)}) is over, last lesson ${fmtDate(b.last)}: the school’s FreeTAS questions on the whole subject first (${what(n, pool)}).`,
      },
      false,
    );
  }

  // 3. earlier lessons whose topics you set: the rest of the pool, then the ones answered wrong
  const earlier = [...taughtTopics(state, addDays(date, -1)).entries()]
    .filter(([t, on]) => daysBetween(on, date) <= POOL_DAYS && ctx.freetas.topics[t])
    .filter(([t]) => !done.has(ctx.freetas.topics[t].subject) && (!only || only.includes(ctx.freetas.topics[t].subject)))
    .sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  for (const [topic, on] of earlier) {
    const m = ctx.freetas.topics[topic];
    const subs = lessonSubs(ctx, topic, addDays(date, -POOL_DAYS));
    const pool = poolOf(ctx, topic, subs);
    if (pool < 1) {
      const n = Math.min(10, down5(m.wrongOpen), Math.floor(Math.min(left, ctx.budget * 0.25) / per(m.subject)));
      if (daysBetween(on, date) <= 3 && n >= 5)
        add(
          {
            subject: m.subject,
            mode: 'afterLesson',
            topics: [topic],
            questions: n,
            reason: `FreeTAS first: the school’s questions on ${label(topic)} you answered wrong after your lesson on ${fmtDate(on)}, then ATPLQ.`,
          },
          true,
          m.wrongOpen,
          5,
        );
      continue;
    }
    const n = sized(pool, m.subject, Math.min(left, old));
    if (!n) break;
    add(
      {
        subject: m.subject,
        mode: 'unseen',
        topics: [topic],
        subtopics: subs,
        questions: n,
        more: pool - n || undefined,
        reason: `FreeTAS first: the rest of the school’s pool from your lesson on ${fmtDate(on)} (${what(n, pool)}).`,
      },
      true,
    );
  }
}

function todaysLessons(ctx: Ctx, share: number) {
  const items = lessonItems(ctx);
  if (!items.length) return;
  let left = ctx.budget * share;
  const per = left / items.length;
  for (const { topic, entry } of items) {
    const m = ctx.atplq.topics[topic];
    if (!m || unseenLeft(m) < 5) continue;
    // on a full day at least 10 questions on the first lessons rather than too few on each
    const n = Math.min(
      30,
      down5(unseenLeft(m)),
      qForMinutes(ctx, m.subject, Math.min(Math.max(per, 10 * minutesPerQuestion(ctx.state, m.subject)), left)),
    );
    const t = addTask(ctx, {
      bank: 'atplq',
      subject: m.subject,
      mode: 'unseen',
      topics: [topic],
      subtopics: subtopicsFor(m, n),
      questions: n,
      reason: `Today’s lesson${entry.start ? ` at ${entry.start}` : ''}: practise it this evening while it is fresh. A short review follows tomorrow.`,
    });
    if (t) left -= t.minutes;
  }
}

/* ---------- phases ---------- */

function standardDay(ctx: Ctx, sprint: boolean) {
  const cfg = reviewConfig(ctx.state.settings);
  const weak = Object.values(ctx.atplq.topics).some((m) => m.lastPractice && m.score != null && m.score < cfg.keepMark);
  // the share set for reviews; more while a topic is weak, less in the sprint where coverage comes first
  const cap = ctx.budget * Math.min(0.8, Math.max(0.15, cfg.share + (weak ? 0.15 : 0) - (sprint ? 0.1 : 0)));
  const pt = focusPT(ctx.state, ctx.date);
  if (pt)
    ctx.notes.push(
      `${pt.name} on ${fmtDate(pt.date)} (in ${daysBetween(ctx.date, pt.date)} days): ${pt.subjects.map((c) => SUBJECT[c].short).join(', ') || 'its subjects'} get more questions until then.`,
    );
  // the school's whole pool on the lessons first, then the reviews, then ATPLQ on the lessons
  lessonPools(ctx, 0.8, 0.5);
  reviewsFor(ctx, Math.min(cap, ctx.budget * 0.8));
  todaysLessons(ctx, 0.6);
  // a second pass hands minutes a subject could not use (few questions left) to the next ones
  for (let i = 0; i < 2 && ctx.budget >= 15; i++) if (!unseenFor(ctx, ctx.budget)) break;
  mixedFill(ctx);
}

function ptPrepDay(ctx: Ctx) {
  const pt = phaseOf(ctx.date, ctx.state).exam!;
  const ft = ctx.budget * ctx.state.settings.ptPrepShare;
  ctx.notes.push(`${pt.name} on ${fmtDate(pt.date)}: the school question bank (FreeTAS) comes first, ATPLQ keeps your LBA subjects warm.`);
  const before = ctx.budget;
  reviewsFor(ctx, ft * 0.4, 'freetas', pt.subjects);
  // new FreeTAS questions on the whole subject once its block is over (or on lessons whose topics you set)
  const rest = ft - (before - ctx.budget);
  if (rest > 0 && ctx.budget > 0) lessonPools(ctx, rest / ctx.budget, rest / ctx.budget, pt.subjects);
  // whatever FreeTAS could not use (no topics, all seen) goes to wrong answers in the PT subjects
  const spent = before - ctx.budget;
  if (ft - spent >= 15 && pt.subjects.length) {
    const c = [...pt.subjects].sort((a, b) => (ctx.freetas.subjects[a].score ?? 101) - (ctx.freetas.subjects[b].score ?? 101))[0];
    addTask(ctx, {
      bank: 'freetas',
      subject: c,
      mode: 'mixed',
      topics: [],
      questions: qForMinutes(ctx, c, ft - spent),
      reason: `Practise ${SUBJECT[c].short} for ${pt.name}.`,
    });
  }
  if (ctx.budget >= 20) {
    reviewsFor(ctx, ctx.budget * 0.6);
    unseenFor(ctx, ctx.budget);
  }
}

function mockDay(ctx: Ctx) {
  const { state, date } = ctx;
  const w = lbaWindow(state)!;
  const examDayOf = (c: SubjectCode) => {
    const e = lbaExams(state).find((x) => x.subjects.includes(c));
    return e ? e.date : '9999';
  };
  // last 100 real exam questions, earliest exam day first
  const from = addDays(w.start, -state.settings.last100Days);
  if (date >= from) {
    const done = new Set(state.logs.filter((l) => l.mode === 'last100' && l.date >= from && l.date < date).map((l) => l.subject));
    const todo = SUBJECTS.map((s) => s.code)
      .filter((c) => !done.has(c))
      .sort((a, b) => (examDayOf(a) < examDayOf(b) ? -1 : 1));
    const k = Math.ceil(todo.length / Math.max(1, daysBetween(date, w.start)));
    for (const c of todo.slice(0, k))
      addTask(ctx, {
        bank: 'atplq',
        subject: c,
        mode: 'last100',
        topics: [],
        questions: 100,
        reason: `Final check before the LBA (${SUBJECT[c].short} on ${examDayOf(c) === '9999' ? 'an LBA day' : fmtDate(examDayOf(c))}): the questions that came up most recently.`,
      });
  }
  // mock exams: subjects with no or weak mocks first, never the same subject two days in a row
  const need = (c: SubjectCode) => {
    const ms = ctx.atplq.subjects[c].mocks,
      last = ms.at(-1)?.pct;
    return (
      (ms.length ? 0 : 4) +
      (last != null && last < SAFE_MARK ? 2 : 0) +
      (ms.length < 2 ? 1 : 0) +
      (1 - ctx.atplq.subjects[c].seen / Math.max(1, ctx.atplq.subjects[c].total))
    );
  };
  const recent = (c: SubjectCode) => ctx.atplq.subjects[c].mocks.some((m) => daysBetween(m.date, date) <= 2);
  const pool = SUBJECTS.map((s) => s.code)
    .filter((c) => !recent(c))
    .sort((a, b) => need(b) - need(a));
  let mockMin = 0;
  const total = ctx.budget;
  for (const c of pool) {
    if (ctx.tasks.filter((t) => t.mode === 'mock').length >= 3) break;
    const s = SUBJECT[c];
    if (mockMin + s.examMinutes > total * 0.6) continue;
    const ms = ctx.atplq.subjects[c].mocks;
    addTask(ctx, {
      bank: 'atplq',
      subject: c,
      mode: 'mock',
      topics: [],
      questions: s.examQuestions,
      minutes: s.examMinutes,
      reason: ms.length
        ? `Last mock ${Math.round(ms.at(-1)!.pct)} %${ms.at(-1)!.pct < SAFE_MARK ? ', under your 85 % target' : ''}.`
        : 'No mock exam in this subject yet.',
    });
    mockMin += s.examMinutes;
  }
  // after the mocks: wrong answers in the weakest of today's subjects, then unseen where coverage is lowest
  const todays = [...new Set(ctx.tasks.map((t) => t.subject))];
  const w2 = (todays.length ? todays : SUBJECTS.map((s) => s.code)).sort(
    (a, b) => (ctx.atplq.subjects[a].score ?? 101) - (ctx.atplq.subjects[b].score ?? 101),
  )[0];
  if (ctx.budget >= 15 && w2)
    addTask(ctx, {
      bank: 'atplq',
      subject: w2,
      mode: 'wrong',
      topics: [],
      questions: Math.min(30, qForMinutes(ctx, w2, ctx.budget * 0.5)),
      reason: 'Wrong answers of your weakest subject today, while the mock is fresh.',
    });
  if (ctx.budget >= 15) unseenFor(ctx, ctx.budget);
}

function lbaDay(ctx: Ctx, next: SubjectCode[], label: string) {
  for (const c of next)
    addTask(ctx, {
      bank: 'atplq',
      subject: c,
      mode: 'wrong',
      topics: [],
      questions: 15,
      reason: `${label}: light touch only, then stop and sleep.`,
    });
}

/* ---------- time of day ---------- */

/**
 * Hard work at the time of day you score best: new questions, sets after a lesson and weak topics there,
 * reviews and the rest at your other usual times. The school's sets right after a lesson stay first.
 */
function byTimeOfDay(ctx: Ctx) {
  const { state, date } = ctx;
  if (!ctx.tasks.length || !learnSwitches(state).timeOfDay) return;
  const h = logHabits(state);
  if (!h.best || h.average == null) return;
  const pctOf = (p: DayPart) => h.parts.find((x) => x.part === p)?.pct ?? 0;
  // before school only if the lessons leave the morning free
  const school = state.timetable.some((e) => e.date === date && isLesson(e) && (!e.start || e.start < '12:00'));
  const usable = (p: DayPart) => !(school && p === 'morning');
  const order = [...new Set([h.best, ...h.usual])].filter(usable).sort((a, b) => pctOf(b) - pctOf(a));
  const best = order[0];
  if (!best) return;
  const other = order[1] ?? best;
  const keep = state.settings.review?.keepMark ?? 75;
  const hardIds = new Set(h.hard.map((t) => t.id));
  const hard = (t: Task) =>
    t.mode === 'unseen' ||
    t.mode === 'afterLesson' ||
    t.topics.some((id) => {
      const m = (t.bank === 'atplq' ? ctx.atplq : ctx.freetas).topics[id];
      return hardIds.has(id) || (m?.score != null && m.score < keep);
    });
  const front = ctx.front ?? 0;
  ctx.tasks.forEach((t, i) => {
    if (i >= front) t.when = hard(t) ? best : other;
  });
  const rest = ctx.tasks.slice(front).sort((a, b) => DAY_PARTS.indexOf(a.when!) - DAY_PARTS.indexOf(b.when!));
  ctx.tasks.splice(front, rest.length, ...rest);
  if (ctx.tasks.some((t) => t.when === best))
    ctx.notes.push(
      `Learned from you: you score best in the ${DAY_PART_LABEL[best].toLowerCase()} (${Math.round(pctOf(best))} % against ${Math.round(h.average)} % on average), so new and hard topics go there.`,
    );
}

/* ---------- entry points ---------- */

export function planDay(date: ISODate, state: PlannerState, extraLogs: ResultLog[] = []): DayPlan {
  const info = phaseOf(date, state);
  const dayType = dayTypeOf(date, state, info);
  const minutes = minutesAvailable(date, state, info);
  // on normal study days: as much as you usually manage on this weekday
  // a time you set for the day is taken as it is, not scaled by your weekday habits
  const setForDay = state.settings.dayMinutes?.[date] != null && !state.settings.restDays.includes(date);
  const week =
    (info.phase === 'course' || info.phase === 'sprint') && minutes > 0 && !setForDay && learnSwitches(state).weekdays
      ? weekdayShare(state, date)
      : null;
  const share = week && Math.abs(week.share - 1) >= 0.05 ? week.share : 1;
  const ctx: Ctx = {
    state,
    date,
    atplq: buildModel(state, date, 'atplq', extraLogs),
    freetas: buildModel(state, date, 'freetas', extraLogs),
    tasks: [],
    notes: [],
    budget: Math.round(minutes * share),
    daysCache: new Map(),
  };
  if (setForDay && minutes > 0) ctx.notes.push(`You set ${fmtMinutes(minutes)} for this day; what does not fit goes to the next days.`);
  if (share !== 1 && !state.settings.restDays.includes(date))
    ctx.notes.push(
      share < 1
        ? `Learned from you: on ${WEEKDAY[week!.day]}s you usually do about ${Math.round(share * 100)} % of the plan, so ${fmtMinutes(ctx.budget)} is planned instead of ${fmtMinutes(minutes)}. The rest goes to the other days.`
        : `Learned from you: on ${WEEKDAY[week!.day]}s you usually do more than planned, so ${fmtMinutes(ctx.budget)} is planned instead of ${fmtMinutes(minutes)}.`,
    );
  const plan = (): DayPlan => {
    if (info.phase === 'course' || info.phase === 'sprint' || info.phase === 'ptPrep') byTimeOfDay(ctx);
    // say so when a weak exam result moved a subject up today
    const lifted = [...new Set(ctx.tasks.map((t) => t.subject))]
      .map((c) => ({ c, b: examBoost(state, c, date) }))
      .filter((x): x is { c: SubjectCode; b: NonNullable<ReturnType<typeof examBoost>> } => !!x.b && x.b.factor >= 1.1);
    if (lifted.length)
      ctx.notes.push(
        `From your exam results: ${lifted.map((x) => `${SUBJECT[x.c].short} (${x.b.score} % in ${ptBlocks(state).find((b) => b.days.some((d) => d.id === x.b.exam.id))?.name ?? x.b.exam.name})`).join(', ')} under ${PASS_MARK} %, so ${lifted.length > 1 ? 'they come' : 'it comes'} up more often.`,
      );
    return {
      date,
      phase: info.phase,
      dayType,
      minutesAvailable: minutes,
      tasks: ctx.tasks,
      notes: ctx.notes,
      createdAt: new Date().toISOString(),
      ...(share !== 1 ? { learnedShare: share } : {}),
    };
  };

  if (state.settings.restDays.includes(date)) {
    ctx.notes.push('Rest day. Due reviews move to the next days.');
    return plan();
  }
  switch (info.phase) {
    case 'before':
      ctx.notes.push(`Your plan starts on ${fmtDate(state.settings.planStart)}.`);
      return plan();
    case 'after':
      ctx.notes.push('The LBA exams are behind you.');
      return plan();
    case 'pt':
      ctx.notes.push(`${info.exam!.name} today. No practice planned. Good luck.`);
      return plan();
    case 'lba': {
      const tomorrow = lbaExams(state)
        .filter((e) => e.date === addDays(date, 1))
        .flatMap((e) => e.subjects);
      ctx.notes.push(`LBA exam day ${info.examDay}. Read every question to the end; flag and come back instead of getting stuck.`);
      if (tomorrow.length) lbaDay(ctx, tomorrow, 'Tonight, for tomorrow');
      return plan();
    }
    case 'eve': {
      const first = lbaExams(state)[0];
      ctx.notes.push('Exam eve: only a light review. No new questions.');
      lbaDay(ctx, first?.subjects.slice(0, 2) ?? [], 'Exam eve');
      return plan();
    }
    case 'mock':
      ctx.notes.push('Mock exam weeks: timed mocks, then your wrong answers.');
      mockDay(ctx);
      return plan();
    case 'ptPrep':
      ptPrepDay(ctx);
      return plan();
    case 'sprint':
      standardDay(ctx, true);
      return plan();
    default:
      standardDay(ctx, false);
      if (!ctx.tasks.length && minutes > 0)
        ctx.notes.push('Nothing to practise yet: mark finished subjects on the Progress page, or add lessons in the Timetable.');
      return plan();
  }
}

/** Simulated results for a plan, used to forecast the next days. */
export function simulateLogs(plan: DayPlan, state: PlannerState, extra: ResultLog[]): ResultLog[] {
  const m = buildModel(state, plan.date, 'atplq', extra);
  return plan.tasks.map((t) => {
    const scores = t.topics.map((id) => m.topics[id]?.score).filter((v): v is number => v != null);
    const base = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 78;
    const pct = t.mode === 'review' || t.mode === 'afterLesson' || t.mode === 'wrong' ? Math.min(88, base + 8) : base;
    return {
      id: `sim-${plan.date}-${t.id}`,
      date: plan.date,
      bank: t.bank,
      subject: t.subject,
      topics: t.topics,
      subtopics: t.subtopics,
      mode: t.mode,
      questions: t.questions,
      pct,
      source: 'manual',
    };
  });
}

export interface ForecastDay {
  date: ISODate;
  plan: DayPlan;
  frozen: boolean;
}

/** Plans for n days from `from`: fixed plans where they exist, otherwise forecasts that assume every earlier day is done. */
export function forecast(state: PlannerState, from: ISODate, n: number): ForecastDay[] {
  const out: ForecastDay[] = [];
  const sim: ResultLog[] = [];
  for (let i = 0; i < n; i++) {
    const date = addDays(from, i);
    const frozen = state.plans[date];
    const plan = frozen ?? planDay(date, state, sim);
    out.push({ date, plan, frozen: !!frozen });
    const logged = new Set(state.logs.filter((l) => l.date === date && l.taskId).map((l) => l.taskId));
    sim.push(...simulateLogs({ ...plan, tasks: plan.tasks.filter((t) => !logged.has(t.id)) }, state, sim));
  }
  return out;
}

const taskKey = (t: Task) => `${t.bank}|${t.subject}|${t.mode}|${t.topics.join()}`;
const sameDay = (a: DayPlan, b: DayPlan) =>
  JSON.stringify({ ...a, createdAt: '', changes: undefined }) === JSON.stringify({ ...b, createdAt: '', changes: undefined });

/**
 * Today's plan after a change of any kind (exams, timetable, settings, results, a new version of the rules).
 * Sets already done stay exactly as they were; the open sets follow the fresh plan, in the time that is left
 * after what you have done today, also outside the plan. Returns `old` itself when nothing changes.
 */
export function refreshPlan(old: DayPlan | undefined, state: PlannerState, fresh: DayPlan = planDay(old?.date ?? '', state)): DayPlan {
  if (!old) return fresh;
  const todays = state.logs.filter((l) => l.date === fresh.date && l.mode !== 'preview');
  const doneIds = new Set(todays.map((l) => l.taskId).filter((id): id is string => !!id && old.tasks.some((t) => t.id === id)));
  const kept = old.tasks.filter((t) => doneIds.has(t.id));
  const keptKeys = new Set(kept.map(taskKey));
  const outside = todays
    .filter((l) => !l.taskId || !doneIds.has(l.taskId))
    .reduce((a, l) => a + (l.minutes ?? l.questions * minutesPerQuestion(state, l.subject, l.bank)), 0);
  let room = Math.round(fresh.minutesAvailable * (fresh.learnedShare ?? 1)) - kept.reduce((a, t) => a + t.minutes, 0) - Math.round(outside);
  const open: Task[] = [];
  for (const t of fresh.tasks.filter((x) => !keptKeys.has(taskKey(x)))) {
    // a done set counts against the day: what no longer fits is left out, the later sets first
    if (kept.length + Math.round(outside) > 0 && t.minutes > room) continue;
    open.push(t);
    room -= t.minutes;
  }
  // open sets keep their old number where they stay the same, new ones take a free number
  const used = new Set(kept.map((t) => t.id));
  const oldOpen = new Map(old.tasks.filter((t) => !doneIds.has(t.id)).map((t) => [taskKey(t), t.id]));
  let n = 1;
  const free = () => {
    while (used.has(`t${n}`)) n++;
    return `t${n}`;
  };
  const withIds = open.map((t) => {
    const prev = oldOpen.get(taskKey(t));
    const id = prev && !used.has(prev) ? prev : free();
    used.add(id);
    return { ...t, id };
  });
  const notes = [...fresh.notes];
  if (outside >= 5)
    notes.push(
      `You have practised about ${fmtMinutes(Math.round(outside))} outside the plan today: that time counts, so the open sets are fewer.`,
    );
  const next: DayPlan = { ...fresh, tasks: [...kept, ...withIds], notes, createdAt: old.createdAt };
  if (sameDay(next, old)) return old;
  // which open sets came in and which went, by what they are (a set that only got bigger or smaller is neither)
  const was = new Set(old.tasks.filter((t) => !doneIds.has(t.id)).map(taskKey));
  const now = new Set(withIds.map(taskKey));
  const ref = (t: Task): PlanChange => ({ bank: t.bank, subject: t.subject, mode: t.mode });
  const added = withIds.filter((t) => !was.has(taskKey(t))).map(ref);
  const removed = old.tasks.filter((t) => !doneIds.has(t.id) && !now.has(taskKey(t))).map(ref);
  const { changes: _keep, ...rest } = next;
  return {
    ...rest,
    createdAt: fresh.createdAt,
    ...(added.length || removed.length
      ? { changes: { at: fresh.createdAt, added, removed } }
      : old.changes
        ? { changes: old.changes }
        : {}),
  };
}
