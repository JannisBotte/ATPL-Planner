/**
 * The daily plan: which bank, subject, topic, mode and how many questions, sized to the
 * minutes the day has. Pure: planDay(date, state) depends only on its arguments.
 */
import { addDays, daysBetween, eachDay, fmtDate } from '../domain/dates';
import { PASS_MARK, SAFE_MARK, SUBJECT, SUBJECTS, examMinutesPerQuestion, subtopicById, topicById } from '../domain/syllabus';
import type { Bank, DayPlan, ISODate, Mode, PlannerState, ResultLog, SubjectCode, Task } from '../domain/types';
import { reviewConfig } from '../domain/defaults';
import { stepsFor } from './clickpath';
import { buildModel, coverageOf, unseenLeft, type Model, type TopicModel } from './model';
import {
  dayTypeOf,
  lbaExams,
  lbaWindow,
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
export const minutesPerQuestion = (state: PlannerState, code: SubjectCode) => examMinutesPerQuestion(code) * speedFactor(state);

/** Topics open for unseen questions on a date. */
export function availableTopics(state: PlannerState, code: SubjectCode, date: ISODate, phase = phaseOf(date, state).phase): string[] {
  const all = SUBJECT[code].topics.map((t) => t.id);
  if (phase === 'sprint' || phase === 'mock' || phase === 'eve' || phase === 'lba') return all;
  const st = subjectStatusOn(state, code, date);
  if (st === 'finished') return all;
  if (st === 'notStarted') return [];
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

function addTask(ctx: Ctx, t: Omit<Task, 'id' | 'steps' | 'minutes'> & { minutes?: number }, wrongEstimate = 0): Task | null {
  if (t.questions < 5) return null;
  const minutes = t.minutes ?? Math.round(t.questions * minutesPerQuestion(ctx.state, t.subject));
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
function lessonTas(ctx: Ctx, t: Omit<Task, 'id' | 'steps' | 'minutes' | 'bank'>, wrongEstimate = 0): Task | null {
  // a FreeTAS set on the topic is already planned (PT prep days plan FreeTAS reviews first)
  if (ctx.tasks.some((x) => x.bank === 'freetas' && x.mode === t.mode && x.topics.includes(t.topics[0]))) return null;
  const task = addTask(ctx, { ...t, bank: 'freetas' }, wrongEstimate);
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

/** Questions for a FreeTAS lesson set on one topic: new ones while there are, otherwise none. */
const tasSize = (ctx: Ctx, topic: string, most: number, minutes: number) => {
  const m = ctx.freetas.topics[topic];
  if (!m) return 0;
  return Math.min(most, down5(unseenLeft(m) + Math.min(m.wrongOpen, most)), qForMinutes(ctx, m.subject, minutes));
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
        weakFactor(m.score);
      due.push({ ...d, m, prio });
    }
  }
  due.sort((a, b) => b.prio - a.prio);
  let left = cap;
  const groups = new Map<string, { code: SubjectCode; mode: Mode; items: { d: DueReview; m: TopicModel; n: number; tas: number }[] }>();
  for (const d of due) {
    if (left < 10 || groups.size >= 5) break;
    const mode: Mode = d.afterLesson ? 'afterLesson' : 'review';
    const key = d.m.subject + mode;
    const g = groups.get(key) ?? { code: d.m.subject, mode, items: [] };
    if (g.items.length >= 3) continue;
    const per = minutesPerQuestion(state, d.m.subject);
    // after a lesson the school's FreeTAS questions on it come first, out of the same minutes
    const tas = d.afterLesson && bank === 'atplq' ? tasSize(ctx, d.m.id, 10, left * 0.4) : 0;
    const n = Math.min(reviewSize(d.m, d.step, cfg.keepMark), down5((left - tas * per) / per));
    if (n < 5 && tas < 5) continue;
    g.items.push({ d, m: d.m, n: Math.max(0, n), tas });
    groups.set(key, g);
    left -= (Math.max(0, n) + tas) * per;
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
    for (const { m, tas } of g.items)
      if (tas >= 5)
        lessonTas(
          ctx,
          {
            subject: g.code,
            mode: 'afterLesson',
            topics: [m.id],
            questions: tas,
            reason: `FreeTAS first: the school’s questions on ${label(m.id)} from your lesson, then the ATPLQ review below.`,
          },
          ctx.freetas.topics[m.id]?.wrongOpen ?? 0,
        );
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
  return { rank: (left / Math.max(1, total)) * Math.sqrt(weakFactor(sm.score)) * stale * near * focus, pace: left / days };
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

/** The school's FreeTAS questions on today's lessons: planned before everything else, out of `share` of the day. */
function todaysLessonsTas(ctx: Ctx, share: number) {
  const items = lessonItems(ctx);
  if (!items.length) return;
  let left = ctx.budget * share;
  const per = left / items.length;
  for (const { topic, entry } of items) {
    const n = tasSize(ctx, topic, 15, Math.min(Math.max(per, left / 2), left));
    const t = lessonTas(ctx, {
      subject: ctx.freetas.topics[topic]?.subject ?? entry.subject!,
      mode: 'unseen',
      topics: [topic],
      questions: n,
      reason: `Today’s lesson${entry.start ? ` at ${entry.start}` : ''}: FreeTAS first, the school’s own questions on it, then the ATPLQ set.`,
    });
    if (t) left -= t.minutes;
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

/** Questions skimmed per topic in a lesson preview, and the minutes it takes. */
export const PREVIEW_QUESTIONS = 10;
export const PREVIEW_MINUTES = 10;

/** Previews for tomorrow's lessons on new topics: most asked subtopics named as the focus. */
function previewsFor(ctx: Ctx): Omit<Task, 'id' | 'steps'>[] {
  const { state, date } = ctx;
  const next = addDays(date, 1);
  const out: Omit<Task, 'id' | 'steps'>[] = [];
  const taught = taughtTopics(state, date);
  for (const { topic, entry } of lessonTopicsOn(state, next)) {
    if (out.length >= 2) break;
    const m = ctx.atplq.topics[topic];
    const ref = topicById(topic);
    // only before the first lesson on a topic, and only while little of it is seen
    if (!m || !ref || taught.has(topic) || coverageOf(m) >= 0.3) continue;
    const focus = Object.entries(m.subTotal)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .filter(([, n]) => n >= 1);
    const focusText = focus.length
      ? ` Most exam questions are on ${focus.map(([id, n]) => `${id} ${subtopicTitle(id)} (~${Math.round(n)})`).join(', ')}: look out for these in the lesson.`
      : '';
    out.push({
      bank: 'atplq',
      subject: m.subject,
      mode: 'preview',
      topics: [topic],
      subtopics: focus.map(([id]) => id),
      questions: PREVIEW_QUESTIONS,
      minutes: PREVIEW_MINUTES,
      reason: `Lesson tomorrow${entry.start ? ` at ${entry.start}` : ''}: ${ref.topic.id} ${ref.topic.title}. Skim how the exam asks about it so the lesson makes more sense.${focusText} This set does not count for your score.`,
    });
  }
  return out;
}

const subtopicTitle = (id: string) => subtopicById(id)?.subtopic.title ?? '';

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
  // tomorrow's previews are small and come last, but their time is kept free first
  const previews = sprint ? [] : previewsFor(ctx).filter((p) => p.minutes <= ctx.budget * 0.2);
  const reserved = previews.reduce((a, p) => a + p.minutes, 0);
  ctx.budget -= reserved;
  // the school's questions on today's lessons first, then the reviews, then ATPLQ on the lessons
  todaysLessonsTas(ctx, 0.25);
  reviewsFor(ctx, Math.min(cap, ctx.budget * 0.8));
  todaysLessons(ctx, 0.6);
  // a second pass hands minutes a subject could not use (few questions left) to the next ones
  for (let i = 0; i < 2 && ctx.budget >= 15; i++) if (!unseenFor(ctx, ctx.budget)) break;
  mixedFill(ctx);
  ctx.budget += reserved;
  for (const p of previews) addTask(ctx, p);
}

function ptPrepDay(ctx: Ctx) {
  const pt = phaseOf(ctx.date, ctx.state).exam!;
  const ft = ctx.budget * ctx.state.settings.ptPrepShare;
  ctx.notes.push(`${pt.name} on ${fmtDate(pt.date)}: the school question bank (FreeTAS) comes first, ATPLQ keeps your LBA subjects warm.`);
  const before = ctx.budget;
  reviewsFor(ctx, ft * 0.4, 'freetas', pt.subjects);
  unseenFor(ctx, ft - (before - ctx.budget), 'freetas', pt.subjects);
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

/* ---------- entry points ---------- */

export function planDay(date: ISODate, state: PlannerState, extraLogs: ResultLog[] = []): DayPlan {
  const info = phaseOf(date, state);
  const dayType = dayTypeOf(date, state, info);
  const minutes = minutesAvailable(date, state, info);
  const ctx: Ctx = {
    state,
    date,
    atplq: buildModel(state, date, 'atplq', extraLogs),
    freetas: buildModel(state, date, 'freetas', extraLogs),
    tasks: [],
    notes: [],
    budget: minutes,
    daysCache: new Map(),
  };
  const plan = (): DayPlan => ({
    date,
    phase: info.phase,
    dayType,
    minutesAvailable: minutes,
    tasks: ctx.tasks,
    notes: ctx.notes,
    createdAt: new Date().toISOString(),
  });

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
