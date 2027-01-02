/**
 * The daily plan: which bank, subject, topic, mode and how many questions, sized to the
 * minutes the day has. Pure: planDay(date, state) depends only on its arguments.
 */
import { addDays, daysBetween, eachDay, fmtDate, fmtMinutes } from '../domain/dates';
import { PASS_MARK, SAFE_MARK, SUBJECT, SUBJECTS, examMinutesPerQuestion, examTime, subtopicById, topicById } from '../domain/syllabus';
import type { Bank, DayPlan, FocusDay, ISODate, Mode, PlanChange, PlannerState, ResultLog, SubjectCode, Task } from '../domain/types';
import { reviewConfig } from '../domain/defaults';
import { LIGHT, stepsFor } from './clickpath';
import { buildModel, coverageOf, unseenLeft, type Model, type SimLog, type TopicModel } from './model';
import { plannedShare } from './reviewShare';
import {
  dayTypeOf,
  entriesOn,
  examBoost,
  blockScores,
  ptBlocks,
  lbaExams,
  lbaWindow,
  blockDone,
  LESSONS_OVER,
  isLesson,
  lessonTopicsOn,
  isPtEve,
  minutesAvailable,
  mockStart,
  writtenSubjects,
  nextExamFor,
  phaseOf,
  progressTests,
  subjectStatusOn,
  hadSoFar,
  practice,
  setSubtopics,
  type Had,
  taughtTopics,
} from './phases';
import { withTests } from './rounds';
import { withMix } from './reviewMix';
import { holdNote } from './memory';
import { examPct, isExamMode } from './mockResult';
import { dueOn, reviewSize, type DueReview } from './review';
import { LESSON_FT_SHARE, PREP_REVIEW, ptPool, ptWindow, type PoolTopic, type PtWindow } from './ptPool';
import { doneIds, setDone } from './setDone';
import { isCumulativePt } from '../domain/freetasPts';
import { DAY_PARTS, DAY_PART_LABEL, WEEKDAY, learnSwitches, learnedPace, logHabits, weekdayShare, type DayPart } from './habits';
import { paceFor, type PaceSet } from './pace';
import { stamina } from './stamina';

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
/**
 * Minutes per question: your learned pace when that is on, else your speed setting. `on` says what the questions are
 * (topics, subtopics, kind of set), for your pace there; without it the pace is the subject's.
 */
export const minutesPerQuestion = (state: PlannerState, code: SubjectCode, bank?: Bank, on?: Omit<PaceSet, 'subject' | 'bank'>) =>
  examMinutesPerQuestion(code) * ((learnSwitches(state).pace && paceFor(state, { ...on, subject: code, bank })) || speedFactor(state));
/** Minutes a set takes you, by its topics, subtopics and kind. */
export const minutesFor = (state: PlannerState, set: PaceSet & { questions: number }) =>
  Math.round(set.questions * minutesPerQuestion(state, set.subject, set.bank, set));

/** Topics open for unseen questions on a date. */
export function availableTopics(state: PlannerState, code: SubjectCode, date: ISODate, phase = phaseOf(date, state).phase): string[] {
  const all = SUBJECT[code].topics.map((t) => t.id);
  if (writtenSubjects(state, date).has(code)) return [];
  if (LESSONS_OVER.includes(phase)) return all;
  const st = subjectStatusOn(state, code, date);
  if (st === 'finished') return all;
  if (st === 'notStarted') return [];
  // in class: only the topics you set for the lessons so far, ticked as had on Progress, or chose for a test of your own. That no lesson is
  // left in the calendar does not open the rest: the subject may go on later, or its lessons are not in there yet
  const taught = taughtTopics(state, date);
  const { own } = practice(state.logs);
  const ticked = state.settings.taughtTopics ?? {};
  const { closed, partial } = hadSoFar(state, date);
  return all.filter((t) => !closed.has(t) && (taught.has(t) || partial.has(t) || ticked[t] <= date || own.get(t)! <= date));
}

/** The topics for a set over a whole subject: none named (all of it), or all but those not had yet. */
function wholeSubject(state: PlannerState, code: SubjectCode, date: ISODate): string[] {
  const { closed, partial } = hadSoFar(state, date);
  const ids = SUBJECT[code].topics.map((t) => t.id);
  return ids.some((t) => closed.has(t) || partial.has(t)) ? ids.filter((t) => !closed.has(t)) : [];
}

const UNTOLD_NOTE = 'No new questions yet in ';

/** The subjects of the note that the planner does not know what class covered: Today asks about them instead. */
export const untoldSubjects = (note: string): SubjectCode[] => {
  if (!note.startsWith(UNTOLD_NOTE)) return [];
  const named = note.slice(UNTOLD_NOTE.length, note.indexOf(':')).split(', ');
  return SUBJECTS.filter((s) => named.includes(s.short)).map((s) => s.code);
};

/** Subjects whose lessons are over for now or that the next progress test asks soon, but nothing says what they covered: no new questions until you tell. */
function noteUnknownTopics(ctx: Ctx) {
  const { state, date } = ctx;
  const asked = new Set(windowOf(ctx)?.pool.map((p) => p.subject));
  const codes = SUBJECTS.map((s) => s.code).filter(
    (c) =>
      subjectStatusOn(state, c, date) === 'inClass' &&
      (asked.has(c) || blockDone(state, c, date)) &&
      !availableTopics(state, c, date).length,
  );
  if (!codes.length) return;
  ctx.notes.push(
    `${UNTOLD_NOTE}${codes.map((c) => SUBJECT[c].short).join(', ')}: the planner does not know what class covered. Open the subject on Progress and tick the topics you have had, or set the topics of a lesson.`,
  );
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
  /** The FreeTAS figures of whole topics, also of those had only in part. */
  freetasAll: Model;
  had: Had;
  tasks: Task[];
  notes: string[];
  budget: number;
  daysCache: Map<string, number>;
  /** A subject already planned by a focus day: the rest of the day leaves it out. */
  exclude?: SubjectCode;
  /** New questions planned today per bank and topic: a second pass only takes what is still left. */
  planned: Map<string, number>;
}

/** The figures with only the subtopics had, in topics had in part: no set then counts on the others. */
function onlyHad(model: Model, had: Had): Model {
  if (!had.partial.size) return model;
  const topics = { ...model.topics };
  for (const [t, subs] of had.partial) {
    const m = topics[t];
    if (!m) continue;
    const of = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).filter(([id]) => subs.includes(id)));
    const sum = (r: Record<string, number>) => Object.values(r).reduce((a, v) => a + v, 0);
    const [subTotal, subSeen] = [of(m.subTotal), of(m.subSeen)];
    topics[t] = { ...m, subTotal, subSeen, total: sum(subTotal), seen: Math.min(sum(subTotal), sum(subSeen)) };
  }
  return { ...model, topics };
}

function addTask(ctx: Ctx, set: Omit<Task, 'id' | 'steps' | 'minutes'> & { minutes?: number }, wrongEstimate = 0, least = 5): Task | null {
  if (set.questions < least) return null;
  const t = { ...set, subtopics: setSubtopics(set, ctx.had) };
  const minutes = t.minutes ?? minutesFor(ctx.state, t);
  // the same set twice (a second pass on the same topic) becomes one bigger set
  const same = ctx.tasks.find(
    (x) =>
      x.bank === t.bank &&
      x.subject === t.subject &&
      x.mode === t.mode &&
      x.mode !== 'mock' &&
      !x.timed &&
      !t.timed &&
      x.topics.join() === t.topics.join(),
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
    id: `t${Math.max(0, ...ctx.tasks.map((x) => Number(x.id.slice(1)))) + 1}`,
    steps: stepsFor({ ...t, minutes }, ctx.state.settings, wrongEstimate),
  };
  ctx.tasks.push(task);
  ctx.budget -= minutes;
  return task;
}

const qForMinutes = (ctx: Ctx, code: SubjectCode, minutes: number, mode?: Mode, topics?: string[], bank: Bank = 'atplq') =>
  down5(minutes / minutesPerQuestion(ctx.state, code, bank, { topics, mode }));
/** Minutes per new question in a topic, on the subtopics the next `n` of them come from. */
const perNew = (ctx: Ctx, m: TopicModel, n: number, bank: Bank) =>
  minutesPerQuestion(ctx.state, m.subject, bank, {
    topics: [m.id],
    subtopics: setSubtopics({ topics: [m.id], subtopics: subtopicsFor(m, n) }, ctx.had),
    mode: 'unseen',
  });
const label = (id: string) => topicById(id)?.topic.id ?? id;

/* ---------- reviews ---------- */

function reviewsFor(ctx: Ctx, cap: number, bank: Bank = 'atplq', subjects?: SubjectCode[], only?: Set<string>) {
  const { state, date } = ctx;
  const model = bank === 'atplq' ? ctx.atplq : ctx.freetas;
  const taught = taughtTopics(state, addDays(date, -1));
  const { closed } = ctx.had;
  const due: (DueReview & { m: TopicModel; prio: number })[] = [];
  const phase = phaseOf(date, state).phase;
  const cfg = reviewConfig(state.settings);
  const boosts = new Map(SUBJECTS.map((x) => [x.code, examBoost(state, x.code, date)?.factor ?? 1]));
  for (const s of SUBJECTS) {
    if ((subjects && !subjects.includes(s.code)) || s.code === ctx.exclude) continue;
    const exam = nextExamFor(state, s.code, date)?.date ?? null;
    const avail = new Set(availableTopics(state, s.code, date, phase));
    for (const t of s.topics) {
      if (closed.has(t.id)) continue;
      if (only && !only.has(t.id)) continue;
      const m = model.topics[t.id];
      const lesson = taught.get(t.id) ?? null;
      if (!avail.has(t.id) && !m.lastPractice) continue;
      const d = dueOn(m, lesson, date, cfg, exam);
      if (!d) continue;
      const prio =
        (Math.min(d.overdue, 14) + 1 + (d.afterLesson ? 6 : 0) + Math.min(m.wrongOpen + (d.open ?? 0), 40) / 8) *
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
    const per = minutesPerQuestion(state, d.m.subject, bank, { topics: [d.m.id], mode });
    const n = Math.min(reviewSize(d.m, d.step, cfg.keepMark), down5(left / per));
    // five questions round off a set, but are not worth one (two tests in the bank) of their own
    if (n < (g.items.length ? 5 : 10)) continue;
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
      return `${label(m.id)}: ${last ? `${Math.round(last.pct!)} % last time` : 'practised before'}, review ${d.step + 1} of ${cfg.intervals.length}${d.overdue ? `, ${d.overdue} day${d.overdue > 1 ? 's' : ''} overdue` : ''}${d.open ? `, earlier for ${d.open} questions right only once so far` : ''}${holdNote(m.hold)}`;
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
  let until = exam
    ? exam.kind === 'lba'
      ? (mockStart(state, exam.date) ?? exam.date)
      : exam.date
    : (mockStart(state, date) ?? addDays(date, 120));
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
  // no topic goes into the LBA without a single question answered
  const gap = isLate(state, date) && bank === 'atplq' && topics.some((t) => untouched(model.topics[t])) ? UNTOUCHED_BOOST : 1;
  // a subject you scored under the pass mark in an exam comes up more often for a while
  const weakExam = examBoost(state, code, date)?.factor ?? 1;
  return {
    rank: (left / Math.max(1, total)) * Math.sqrt(weakFactor(sm.score)) * stale * near * focus * weakExam * gap,
    // and gets a bigger share of the minutes: its pace counts as if more were left
    pace: (left / days) * weakExam ** 2,
  };
}

/** From the mock weeks on, a topic never practised comes first, and its subject comes up this much more. */
const UNTOUCHED_BOOST = 3;
const isLate = (state: PlannerState, date: ISODate) => date >= (mockStart(state, date) ?? '9999');
const untouched = (m: TopicModel) => m.seen === 0 && unseenLeft(m) >= 3;

/** Extra weight for the subjects of a progress test in the weeks before it. */
export const PT_FOCUS_BOOST = 1.8;

/**
 * The next progress test whose focus window (settings.ptFocusDays, default 21) includes the date. Not the
 * test over all others (PT6): it has no subjects of its own to put first.
 */
export function focusPT(state: PlannerState, date: ISODate) {
  const days = state.settings.ptFocusDays ?? 21;
  const pt = progressTests(state).find((e) => e.date > date && daysBetween(date, e.date) <= days) ?? null;
  return pt && !isCumulativePt(pt.name) ? pt : null;
}

/** From this share of the average topic on, a topic is named as counting a lot in the LBA. */
export const LBA_HEAVY = 1.5;

const weightOf = (t: string) => topicById(t)?.topic.weight || 1;

/** A topic's share of its subject's LBA questions against the average topic's: 2 counts twice as much. */
export function lbaWeight(t: string): number {
  const ts = SUBJECT[t.slice(0, 3) as SubjectCode]?.topics ?? [];
  const mean = ts.length ? ts.reduce((a, x) => a + (x.weight || 1), 0) / ts.length : 1;
  return weightOf(t) / mean;
}

/**
 * Topics in the order unseen questions should go: least covered first, unstarted before started. In ATPLQ,
 * the bank for the LBA, a topic that counts more in the exam comes earlier, so the biggest gaps close first.
 * `late`, in the mock weeks, what you never practised comes before everything else.
 */
function topicOrder(model: Model, topics: string[], late = false): string[] {
  const urge = (t: string) => {
    const m = model.topics[t];
    const u = (1 - coverageOf(m)) ** 2 * (m.seen > 0 ? 1 : 1.6) * Math.sqrt(weakFactor(m.score));
    if (model.bank !== 'atplq') return u;
    return u * Math.sqrt(lbaWeight(t)) + (late && untouched(m) ? 100 : 0);
  };
  return topics.filter((t) => unseenLeft(model.topics[t]) >= 3).sort((a, b) => urge(b) - urge(a) || weightOf(b) - weightOf(a));
}

/**
 * Subtopics in syllabus order with unseen questions left, up to n questions. The one you score worst in comes first and
 * takes up to half of them.
 */
function subtopicsFor(m: TopicModel, n: number): string[] {
  const out: string[] = [];
  let left = n;
  const weak = m.weakSub?.id;
  const order = Object.entries(m.subTotal).sort(([a], [b]) => +(b === weak) - +(a === weak));
  for (const [id, total] of order) {
    if (left <= 0) break;
    const room = Math.floor(total - (m.subSeen[id] ?? 0));
    if (room < 1) continue;
    out.push(id);
    left -= id === weak ? Math.min(room, n / 2) : room;
  }
  return out;
}

/** Why a set starts with a subtopic out of turn. */
const weakNote = (m: TopicModel, subs?: string[]) =>
  m.weakSub && subs?.includes(m.weakSub.id)
    ? `; ${subtopicById(m.weakSub.id)?.subtopic.title ?? m.weakSub.id} is at ${m.weakSub.pct} %, so more of it now`
    : '';

/** New-question sets smaller than this join the set before, when there is one. */
export const SMALL_SET = 15;

/** A set that grew to the same topics as another one of the day joins it. */
function joinSame(ctx: Ctx, t: Task): Task {
  const topics = (x: Task) => [...x.topics].sort().join();
  const twin = ctx.tasks.find(
    (x) => x !== t && x.bank === t.bank && x.subject === t.subject && x.mode === t.mode && topics(x) === topics(t),
  );
  if (!twin) return t;
  twin.questions += t.questions;
  twin.minutes += t.minutes;
  if (twin.subtopics || t.subtopics) twin.subtopics = [...new Set([...(twin.subtopics ?? []), ...(t.subtopics ?? [])])];
  twin.steps = stepsFor(twin, ctx.state.settings);
  ctx.tasks.splice(ctx.tasks.indexOf(t), 1);
  return twin;
}

/**
 * Two small new-question sets in one subject and bank become one: setting up a test takes as long for ten questions as
 * for forty. A lesson's set takes the other in, never the other way round.
 */
function joinSmall(ctx: Ctx) {
  const small = (t: Task) => t.mode === 'unseen' && !t.timed && t.questions < SMALL_SET;
  for (const t of [...ctx.tasks].filter(small)) {
    const into = ctx.tasks.find(
      (x) =>
        x !== t &&
        ctx.tasks.indexOf(x) < ctx.tasks.indexOf(t) &&
        small(x) &&
        x.bank === t.bank &&
        x.subject === t.subject &&
        new Set([...x.topics, ...t.topics]).size <= 3 &&
        (isLessonSet(x) || !isLessonSet(t)),
    );
    if (!into) continue;
    into.topics = [...new Set([...into.topics, ...t.topics])];
    if (into.subtopics || t.subtopics) into.subtopics = [...new Set([...(into.subtopics ?? []), ...(t.subtopics ?? [])])];
    into.subtopics = setSubtopics(into, ctx.had);
    into.questions += t.questions;
    into.minutes += t.minutes;
    if (into.more || t.more) into.more = (into.more ?? 0) + (t.more ?? 0);
    into.reason += ` ${t.topics.map(label).join(', ')} is in the same set, so you set up one test instead of two.`;
    into.steps = stepsFor(into, ctx.state.settings);
    ctx.tasks.splice(ctx.tasks.indexOf(t), 1);
  }
}

function unseenFor(ctx: Ctx, minutes: number, bank: Bank = 'atplq', only?: SubjectCode[], open?: (code: SubjectCode) => string[]) {
  const { state, date } = ctx;
  const model = bank === 'atplq' ? ctx.atplq : ctx.freetas;
  const phase = phaseOf(date, state).phase;
  const cands = SUBJECTS.filter((s) => (!only || only.includes(s.code)) && s.code !== ctx.exclude)
    .map((s) => {
      const topics = open?.(s.code) ?? availableTopics(state, s.code, date, phase);
      return { code: s.code, topics, ...urgencyOf(ctx, s.code, topics, bank) };
    })
    .filter((c) => c.topics.length && c.rank > 0)
    .sort((a, b) => b.rank - a.rank);
  if (!cands.length) return 0;
  const k = Math.min(cands.length, minutes >= 120 ? 3 : minutes >= 50 ? 2 : 1);
  const picks = cands.slice(0, k);
  const U = picks.reduce((a, c) => a + Math.sqrt(c.pace), 0);
  let used = 0;
  const lessons = new Set(lessonItems(ctx).map((x) => x.topic));
  const plannedOf = (t: string) => ctx.planned.get(`${bank}|${t}`) ?? 0;
  const plan = (t: string, n: number) => ctx.planned.set(`${bank}|${t}`, plannedOf(t) + n);
  for (const [i, c] of picks.entries()) {
    const share = i === picks.length - 1 ? minutes - used : (minutes * Math.sqrt(c.pace)) / U;
    if (qForMinutes(ctx, c.code, share, 'unseen', undefined, bank) < 10) continue;
    let room = share;
    // a set of an earlier pass takes small rests too, unless it is one for today's lesson
    let last: Task | null =
      ctx.tasks
        .filter((x) => x.bank === bank && x.subject === c.code && x.mode === 'unseen' && !x.topics.some((t) => lessons.has(t)))
        .at(-1) ?? null;
    for (const t of topicOrder(model, c.topics, isLate(state, date))) {
      const m = model.topics[t];
      const before = plannedOf(t);
      // the last few questions of a topic still make a five, once
      const left = before ? down5(unseenLeft(m) - before) : Math.max(5, down5(unseenLeft(m)));
      // as many as fit at your pace in this topic
      const per = perNew(ctx, m, Math.min(50, left), bank);
      const n = Math.min(down5(room / per + 1e-6), 50, left);
      if (n < 5) continue;
      // a small rest is not worth a set of its own: it joins the set before as one more topic
      if (n < SMALL_SET && last && (last.topics.length < 3 || last.topics.includes(t))) {
        const extra = Math.round(n * per);
        last.topics = [...new Set([...last.topics, t])];
        if (bank === 'atplq') last.subtopics = [...new Set([...(last.subtopics ?? []), ...subtopicsFor(m, n)])];
        last.subtopics = setSubtopics(last, ctx.had);
        last.questions += n;
        last.minutes += extra;
        last.steps = stepsFor(last, state.settings);
        ctx.budget -= extra;
        room -= n * per;
        used += extra;
        plan(t, n);
        last = joinSame(ctx, last);
        continue;
      }
      const cov = Math.round(coverageOf(m) * 100);
      const exam = nextExamFor(state, c.code, date);
      const subs = bank === 'atplq' ? subtopicsFor(m, n) : undefined;
      const task = addTask(ctx, {
        bank,
        subject: c.code,
        mode: 'unseen',
        topics: [t],
        subtopics: subs,
        questions: n,
        reason: `${cov ? `${cov} % of this topic seen so far` : 'Not started yet'}${bank === 'atplq' && lbaWeight(t) >= LBA_HEAVY ? '; counts a lot in the LBA' : ''}${weakNote(m, subs)}${exam ? `; ${exam.name} on ${fmtDate(exam.date)}` : ''}${m.score != null && m.score < PASS_MARK ? `; recent score ${Math.round(m.score)} %, read every explanation` : ''}.`,
      });
      if (task) {
        room -= n * per;
        used += task.minutes;
        plan(t, n);
        last = task;
      }
    }
  }
  return used;
}

/** A mixed set is at most this long; a second helping in the same subject only when no other one is open. */
const MIXED_MAX = 60;
const MIXED_MOST = 100;

/**
 * Time left with everything open seen: mixed sets to keep it fresh. The weakest and longest rested subjects first, a
 * set of a normal length each, instead of one endless set in one subject. What does not fit into that stays free.
 */
function mixedFill(ctx: Ctx, bank: Bank = 'atplq') {
  if (ctx.budget < 15) return;
  const { state, date } = ctx;
  const model = bank === 'atplq' ? ctx.atplq : ctx.freetas;
  const phase = phaseOf(date, state).phase;
  const rested = (c: SubjectCode) => {
    const last = model.subjects[c].lastPractice;
    return last ? Math.min(14, daysBetween(last, date)) : 14;
  };
  const rank = (c: SubjectCode) => (model.subjects[c].score ?? 101) - rested(c) * 1.5;
  const open = SUBJECTS.map((s) => s.code)
    .filter((code) => code !== ctx.exclude && availableTopics(state, code, date, phase).length)
    .sort((a, b) => rank(a) - rank(b));
  const given = new Map<SubjectCode, number>();
  for (const most of [MIXED_MAX, MIXED_MOST])
    for (const c of open) {
      const before = given.get(c) ?? 0;
      const all = availableTopics(state, c, date, phase);
      const q = Math.min(most - before, qForMinutes(ctx, c, ctx.budget, 'mixed', all, bank));
      if (q < 10) continue;
      addTask(ctx, {
        bank,
        subject: c,
        mode: 'mixed',
        topics: all.length === SUBJECT[c].topics.length ? wholeSubject(state, c, date) : all,
        questions: q,
        reason: 'Everything you can do here is seen: mixed questions keep it fresh until the next lessons.',
      });
      given.set(c, before + q);
    }
  if (given.size && ctx.budget >= 30)
    ctx.notes.push(
      'Everything open is seen and practised enough for today: the time left is yours, or for a topic of your choice under Practise.',
    );
}

/** Time left that is worth filling: this share of the day, and at least so many minutes. */
const REST_SHARE = 0.1;
const REST_LEAST = 4;

/**
 * A rest too short for a set of its own makes a planned set longer, so the day is as long as you chose: the first set
 * of new questions with some left, else a mixed one, else a review. Matters most on short days, where a rest is half the day.
 */
function fillRest(ctx: Ctx) {
  const day = ctx.budget + ctx.tasks.reduce((a, t) => a + t.minutes, 0);
  if (ctx.budget < Math.max(REST_LEAST, day * REST_SHARE)) return;
  const { state } = ctx;
  const spare = (t: Task) => {
    if (t.timed) return 0;
    if (t.mode === 'mixed') return MIXED_MAX - t.questions;
    const model = t.bank === 'atplq' ? ctx.atplq : ctx.freetas;
    if (t.mode === 'review' || t.mode === 'afterLesson')
      return t.topics.reduce((a, id) => a + (t.mode === 'review' ? model.topics[id].seen : model.topics[id].total), 0) - t.questions;
    if (t.mode !== 'unseen') return 0;
    const left = t.topics.reduce((a, id) => a + unseenLeft(model.topics[id]), 0) - t.questions;
    // a lesson's FreeTAS set only has the questions of the subtopics taught
    return Math.floor(t.bank === 'freetas' ? Math.min(left, t.more ?? 0) : left);
  };
  const rank = (t: Task) => (t.mode === 'unseen' ? 0 : t.mode === 'mixed' ? 1 : 2);
  for (const t of [...ctx.tasks].sort((a, b) => rank(a) - rank(b))) {
    const per = t.minutes / t.questions;
    const fits = Math.min(spare(t), Math.floor(ctx.budget / per + 1e-6));
    const was = t.questions;
    // whole fives from 10 on in ATPLQ, as in every set there
    const n = (t.bank === 'atplq' && was + fits >= 10 ? down5(was + fits) : was + fits) - was;
    if (n < 1) continue;
    const extra = Math.round((was + n) * per) - t.minutes;
    t.questions += n;
    t.minutes += extra;
    ctx.budget -= extra;
    if (t.mode === 'unseen') {
      if (t.bank === 'freetas') {
        t.more = t.more! - n || undefined;
        t.reason = t.reason
          .replace(`(${was} of the ${t.questions} not`, `(all ${t.questions} not`)
          .replace(`(${was} of the `, `(${t.questions} of the `);
      }
      // the subtopics planned may be too few for it now
      const m = (t.bank === 'atplq' ? ctx.atplq : ctx.freetas).topics[t.topics[0]];
      const inSubs = t.subtopics?.reduce((a, id) => a + Math.max(0, (m.subTotal[id] ?? 0) - (m.subSeen[id] ?? 0)), 0);
      if (t.topics.length === 1 && t.subtopics?.length && inSubs! < t.questions)
        t.subtopics = setSubtopics(
          { topics: t.topics, subtopics: [...new Set([...t.subtopics, ...subtopicsFor(m, t.questions)])] },
          ctx.had,
        );
    }
    t.steps = stepsFor(t, state.settings);
    if (ctx.budget < REST_LEAST) return;
  }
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

function todaysLessons(ctx: Ctx, share: number) {
  const items = lessonItems(ctx);
  if (!items.length) return;
  let left = ctx.budget * share;
  const per = left / items.length;
  for (const { topic, entry } of items) {
    const m = ctx.atplq.topics[topic];
    if (!m || unseenLeft(m) < 5) continue;
    // on a full day at least 10 questions on the first lessons rather than too few on each
    const each = perNew(ctx, m, Math.min(30, down5(unseenLeft(m))), 'atplq');
    const n = Math.min(30, down5(unseenLeft(m)), down5(Math.min(Math.max(per, 10 * each), left) / each + 1e-6));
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

/* ---------- FreeTAS right after a lesson ---------- */

/** How many days after a lesson its FreeTAS questions are still planned. */
export const LESSON_FT_DAYS = 2;

/**
 * The school's own questions (FreeTAS) on a lesson whose topics you set, before anything else: on the lesson
 * day and, for what is left, the next two days. Topics are never guessed here: the planner can't know what a
 * lesson covered. Everything else on FreeTAS waits for a progress test.
 */
function lessonFreetas(ctx: Ctx): boolean {
  const { state, date } = ctx;
  const before = ctx.tasks.length;
  const phase = phaseOf(date, state).phase;
  let left = ctx.budget * LESSON_FT_SHARE;
  for (let back = 0; back <= LESSON_FT_DAYS && left >= 5; back++) {
    const day = addDays(date, -back);
    const lessons = entriesOn(state, day)
      .filter((e) => isLesson(e) && e.subject && e.topics?.length)
      .sort((a, b) => ((a.start ?? '') < (b.start ?? '') ? -1 : 1));
    for (const e of lessons) {
      const open = new Set(availableTopics(state, e.subject!, date, phase));
      for (const topic of e.topics!) {
        const m = ctx.freetas.topics[topic];
        if (!m || !open.has(topic) || ctx.tasks.some((t) => t.bank === 'freetas' && t.topics.includes(topic))) continue;
        const subs = (e.subtopics ?? []).filter((id) => id.startsWith(`${topic}-`) && m.subTotal[id] != null);
        const unseen = subs.length
          ? Math.min(
              unseenLeft(m),
              subs.reduce((a, id) => a + Math.max(0, m.subTotal[id] - (m.subSeen[id] ?? 0)), 0),
            )
          : unseenLeft(m);
        const all = Math.floor(unseen);
        const each = minutesPerQuestion(state, m.subject, 'freetas', { topics: [topic], subtopics: subs, mode: 'unseen' });
        const n = Math.min(all, Math.floor(left / each));
        const when = back === 0 ? `Today’s lesson${e.start ? ` at ${e.start}` : ''}` : `Your lesson on ${fmtDate(day)}`;
        if (n < 5) {
          // say why, so a missing set never looks like a fault (only for today's lesson, not again each day after)
          if (back === 0)
            ctx.notes.push(
              all < 5
                ? `No FreeTAS set for today’s lesson on ${topic}: the planner counts ${Math.round(m.total)} FreeTAS question${Math.round(m.total) === 1 ? '' : 's'} there and ${all <= 0 ? 'none' : `only ${all}`} you have not seen. If FreeTAS has more, enter its count under Counts › FreeTAS.`
                : `No FreeTAS set for today’s lesson on ${topic} yet: the day has no time left for it. It comes tomorrow.`,
            );
          continue;
        }
        const t = addTask(ctx, {
          bank: 'freetas',
          subject: m.subject,
          mode: 'unseen',
          topics: [topic],
          subtopics: subs.length ? subs : subtopicsFor(m, n),
          questions: n,
          more: all - n || undefined,
          reason: `${when}: the school’s FreeTAS questions on it first (${n === all ? `all ${all}` : `${n} of the ${all}`} not seen yet), then ATPLQ.`,
        });
        if (t) left -= t.minutes;
      }
    }
  }
  return ctx.tasks.length > before;
}

/** A set on a lesson of today or the last days. */
const isLessonSet = (t: Task) => /^(Today’s lesson|Your lesson on)/.test(t.reason);

/** The lesson sets first: FreeTAS on a lesson, then ATPLQ on today's lessons; the rest keeps its order. */
function lessonsFirst(ctx: Ctx) {
  const rank = (t: Task) => (isLessonSet(t) ? (t.bank === 'freetas' ? 0 : 1) : 2);
  ctx.tasks.sort((a, b) => rank(a) - rank(b));
}

/* ---------- FreeTAS: only to get ready for a progress test ---------- */

/**
 * New FreeTAS questions from the test's own pool, out of `minutes`: the topics taught, the least done
 * first, up to three topics per set and two subjects a day. On the test's own prep days its lessons are
 * over, so what is still open of its pool comes too, after the topics known to be taught.
 */
function ptFreetas(ctx: Ctx, win: PtWindow, minutes: number) {
  const { state, date } = ctx;
  const phase = phaseOf(date, state).phase;
  const open = new Map<SubjectCode, Set<string>>();
  const ready = (p: PoolTopic) => {
    if (!open.has(p.subject)) open.set(p.subject, new Set(availableTopics(state, p.subject, date, phase)));
    return open.get(p.subject)!.has(p.topic);
  };
  // a topic already on FreeTAS today (after a lesson) is not planned twice; a review of it only takes some of its questions
  const today = ctx.tasks.filter((t) => t.bank === 'freetas');
  const planned = new Set(today.filter((t) => t.mode !== 'review' && t.mode !== 'wrong').flatMap((t) => t.topics));
  const reviewed = (topic: string) =>
    today.filter((t) => t.mode === 'review' && t.topics.includes(topic)).reduce((a, t) => a + t.questions / t.topics.length, 0);
  const todo = win.pool
    .map((p) => ({ ...p, left: Math.floor(p.left - reviewed(p.topic)) }))
    .filter((p) => p.left >= 1 && !planned.has(p.topic) && (win.prep ? subjectStatusOn(state, p.subject, date) !== 'notStarted' : ready(p)))
    .sort((a, b) => Number(ready(b)) - Number(ready(a)) || b.left / b.count - a.left / a.count);
  const bySubject = new Map<SubjectCode, PoolTopic[]>();
  for (const p of todo) bySubject.set(p.subject, [...(bySubject.get(p.subject) ?? []), p]);
  // the subjects with most left first: two of them, three on a long day (as for ATPLQ)
  const subjects = [...bySubject.entries()]
    .sort((a, b) => b[1].reduce((x, p) => x + p.left, 0) - a[1].reduce((x, p) => x + p.left, 0))
    .slice(0, minutes >= 150 ? 3 : 2);
  let left = minutes;
  for (const [i, [code, ps]] of subjects.entries()) {
    let room = left / (subjects.length - i);
    const picked: PoolTopic[] = [];
    let n = 0;
    for (const p of ps) {
      if (picked.length >= 3) break;
      const per = minutesPerQuestion(state, code, 'freetas', { topics: [p.topic], mode: 'unseen' });
      const k = Math.min(p.left, Math.floor(room / per));
      if (room / per < 5) break;
      picked.push(p);
      n += k;
      room -= k * per;
    }
    if (n < 5) continue;
    const all = win.pool.filter((p) => p.subject === code).reduce((a, p) => a + p.left, 0);
    const task = addTask(ctx, {
      bank: 'freetas',
      subject: code,
      mode: 'unseen',
      topics: picked.map((p) => p.topic),
      questions: n,
      more: all - n || undefined,
      reason: `${win.pt.name} on ${fmtDate(win.pt.date)}: the school’s questions for it (${n} of the ${all} ${SUBJECT[code].short} questions left), so you are through them by the test.`,
    });
    if (task) left -= task.minutes;
  }
}

/**
 * Wrong FreeTAS answers on the test's topics, the most first: up to three subjects, three topics a set.
 * For the test over all others (PT6), where going over your mistakes is worth more than every question once.
 */
function ptWrong(ctx: Ctx, win: PtWindow, minutes: number) {
  const bySubject = new Map<SubjectCode, PoolTopic[]>();
  for (const p of [...win.pool].filter((p) => p.wrong >= 3).sort((a, b) => b.wrong - a.wrong))
    bySubject.set(p.subject, [...(bySubject.get(p.subject) ?? []), p]);
  const subjects = [...bySubject.entries()]
    .sort((a, b) => b[1].reduce((x, p) => x + p.wrong, 0) - a[1].reduce((x, p) => x + p.wrong, 0))
    .slice(0, 3);
  let left = minutes;
  for (const [i, [code, ps]] of subjects.entries()) {
    const picked = ps.slice(0, 3);
    const topics = picked.map((p) => p.topic);
    const open = ps.reduce((a, p) => a + p.wrong, 0);
    const room = left / (subjects.length - i);
    const n = Math.min(down5(picked.reduce((a, p) => a + p.wrong, 0)), qForMinutes(ctx, code, room, 'wrong', topics, 'freetas'));
    if (n < 5) continue;
    const task = addTask(
      ctx,
      {
        bank: 'freetas',
        subject: code,
        mode: 'wrong',
        topics: picked.map((p) => p.topic),
        questions: n,
        reason: `${win.pt.name} on ${fmtDate(win.pt.date)} asks all progress tests: your wrong FreeTAS answers first (${n} of the ${open} open in ${SUBJECT[code].short}).`,
      },
      n,
    );
    if (task) left -= task.minutes;
  }
}

/** FreeTAS for the test over all others: wrong answers, then reviews of its topics, then what is not seen yet. */
function ptCumulative(ctx: Ctx, win: PtWindow, minutes: number) {
  const before = ctx.budget;
  ptWrong(ctx, win, minutes);
  const spent = () => before - ctx.budget;
  const subjects = [...new Set(win.pool.map((p) => p.subject))];
  if (minutes - spent() >= 15) reviewsFor(ctx, (minutes - spent()) * 0.5, 'freetas', subjects, new Set(win.pool.map((p) => p.topic)));
  if (minutes - spent() >= 15) ptFreetas(ctx, win, minutes - spent());
}

/** Whether a note is the one on FreeTAS for a progress test: Today shows its figures as a line of their own. */
export const isPtNote = (note: string) => /FreeTAS\) comes first|: FreeTAS for it/.test(note);

/** The note for a day with FreeTAS for a progress test. */
function ptNote(ctx: Ctx, win: PtWindow) {
  const left = win.pool.reduce((a, p) => a + p.left, 0);
  if (win.cumulative) {
    const wrong = win.pool.reduce((a, p) => a + p.wrong, 0);
    ctx.notes.push(
      `${win.pt.name} on ${fmtDate(win.pt.date)} asks all progress tests: FreeTAS for it${win.prep ? '' : ' from now on'}, your ${wrong.toLocaleString('en-GB')} open wrong answers first, then reviews and the ${left.toLocaleString('en-GB')} questions not seen yet as time allows. ATPLQ for the rest of the day.`,
    );
    return;
  }
  ctx.notes.push(
    win.prep
      ? `${win.pt.name} on ${fmtDate(win.pt.date)}: the school question bank (FreeTAS) comes first${left ? ` (${left} questions left, about ${fmtMinutes(Math.round(win.need))})` : ''}, ATPLQ keeps your LBA subjects warm.`
      : `${win.pt.name} on ${fmtDate(win.pt.date)}: FreeTAS for it from now on, ${left} questions left (about ${fmtMinutes(Math.round(win.need))}), so you are through them by the test. ATPLQ for the rest of the day.`,
  );
}

/** The test FreeTAS is for on this day, without what you said you have not had yet. */
function windowOf(ctx: Ctx): PtWindow | null {
  const win = ptWindow(ctx.state, ctx.date, ctx.freetasAll, (c, on) => minutesPerQuestion(ctx.state, c, 'freetas', on));
  const { closed, partial } = ctx.had;
  if (!win || !win.pool.some((p) => closed.has(p.topic) || partial.has(p.topic))) return win;
  const pool = win.pool
    .filter((p) => !closed.has(p.topic))
    .map((p) => (partial.has(p.topic) ? { ...p, left: Math.min(p.left, Math.round(unseenLeft(ctx.freetas.topics[p.topic]))) } : p));
  const left = (ps: PoolTopic[]) => ps.reduce((a, p) => a + p.left, 0);
  return { ...win, pool, need: (win.need * left(pool)) / Math.max(1, left(win.pool)) };
}

/* ---------- phases ---------- */

/** Days after a progress test in which its lowest result gets a set of its own. */
export const DEBRIEF_DAYS = 7;
/** A result at or over this leaves nothing to follow up. */
const DEBRIEF_MARK = 90;

/**
 * After a progress test with your results entered: one ATPLQ set on its lowest subject, the wrong answers
 * there (or a mixed set when there are none), until you have practised that subject in ATPLQ since the test.
 */
function ptDebrief(ctx: Ctx) {
  const { state, date } = ctx;
  // a test over several days counts as one: its weakest subject may be from the first day
  const pt = ptBlocks(state)
    .filter((b) => b.to < date && daysBetween(b.to, date) <= DEBRIEF_DAYS)
    .at(-1);
  if (!pt) return;
  const low = (Object.entries(blockScores(pt.days)) as [SubjectCode, number][])
    .filter(([c, v]) => SUBJECT[c] && v != null && v < DEBRIEF_MARK)
    .sort((a, b) => a[1] - b[1])[0];
  if (!low) return;
  const [code, pct] = low;
  if (state.logs.some((l) => l.bank === 'atplq' && l.subject === code && l.date > pt.to && l.date < date)) return;
  const { closed } = ctx.had;
  const topics = SUBJECT[code].topics
    .map((t) => ctx.atplq.topics[t.id])
    .filter((m) => m && m.wrongOpen >= 1 && !closed.has(m.id))
    .sort((a, b) => b.wrongOpen - a.wrongOpen);
  const wrong = topics.reduce((a, m) => a + m.wrongOpen, 0);
  const q = Math.min(
    25,
    qForMinutes(
      ctx,
      code,
      ctx.budget * 0.35,
      wrong >= 10 ? 'wrong' : 'mixed',
      wrong >= 10 ? topics.slice(0, 3).map((m) => m.id) : undefined,
    ),
  );
  if (q < 10) return;
  addTask(ctx, {
    bank: 'atplq',
    subject: code,
    mode: wrong >= 10 ? 'wrong' : 'mixed',
    topics: wrong >= 10 ? topics.slice(0, 3).map((m) => m.id) : wholeSubject(state, code, date),
    questions: wrong >= 10 ? Math.min(q, down5(Math.max(10, wrong))) : q,
    reason: `${pt.name}: ${SUBJECT[code].short} was your lowest result (${Math.round(pct)} %). ${
      wrong >= 10 ? 'Its wrong answers in ATPLQ' : 'A mixed ATPLQ set to find the gaps'
    }, while the test is fresh.`,
  });
}

/* ---------- focus days ---------- */

/** Share of the day a focus day set to 'most' gives to its subject. */
export const FOCUS_MOST = 0.7;

/**
 * The subject to offer first for a focus day: the weakest of the next progress test's subjects (one without a
 * score first), else your weakest scored subject, else the first subject of your next exam.
 */
export function suggestedFocus(state: PlannerState, date: ISODate): SubjectCode {
  const model = buildModel(state, date, 'atplq');
  const pt = focusPT(state, date);
  const score = (c: SubjectCode) => model.subjects[c]?.score;
  if (pt?.subjects.length) return [...pt.subjects].sort((a, b) => (score(a) ?? -1) - (score(b) ?? -1))[0];
  const written = writtenSubjects(state, date);
  const scored = SUBJECTS.map((s) => s.code).filter((c) => score(c) != null && !written.has(c));
  if (scored.length) return scored.sort((a, b) => score(a)! - score(b)!)[0];
  const next = [...progressTests(state), ...lbaExams(state)].filter((e) => e.date > date).sort((a, b) => a.date.localeCompare(b.date))[0];
  return next?.subjects[0] ?? SUBJECTS[0].code;
}

/** The focus day set for a date, if any. */
export const focusDayOf = (state: PlannerState, date: ISODate) => state.settings.focusDays?.[date] ?? null;

/**
 * A day given to one subject: its reviews, then unseen questions (on the topics taught, or on every topic when
 * none is known to be, since you chose it), then mixed questions in it if minutes are left. Returns false when the subject has
 * nothing left to practise, so the day is planned as usual.
 */
function focusPart(ctx: Ctx, f: FocusDay): boolean {
  const { state, date } = ctx;
  const code = f.subject;
  if (writtenSubjects(state, date).has(code)) {
    ctx.notes.push(`Focus day set on ${SUBJECT[code].short}, but its LBA exam is behind you: the day is planned as usual.`);
    return false;
  }
  const part = f.share === 'all' ? ctx.budget : Math.round(ctx.budget * FOCUS_MOST);
  const stop = ctx.budget - part;
  const before = ctx.tasks.length;
  reviewsFor(ctx, part * 0.4, 'atplq', [code]);
  const open = (c: SubjectCode) => {
    const taught = availableTopics(state, c, date);
    if (taught.length) return taught;
    const { closed } = ctx.had;
    return SUBJECT[c].topics.map((t) => t.id).filter((t) => !closed.has(t));
  };
  for (let i = 0; i < 2 && ctx.budget - stop >= 15; i++) if (!unseenFor(ctx, ctx.budget - stop, 'atplq', [code], open)) break;
  if (ctx.budget - stop >= 15) {
    const topics = open(code);
    const q = qForMinutes(ctx, code, ctx.budget - stop, 'mixed', topics);
    const whole = topics.length === SUBJECT[code].topics.length;
    if (q >= 10)
      addTask(ctx, {
        bank: 'atplq',
        subject: code,
        mode: 'mixed',
        topics: whole ? wholeSubject(state, code, date) : topics,
        questions: Math.min(q, 100),
        reason: whole
          ? `Focus day: mixed questions over all of ${SUBJECT[code].short} to keep the whole subject in view.`
          : `Focus day: mixed questions over the ${SUBJECT[code].short} topics you have had so far.`,
      });
  }
  if (ctx.tasks.length === before) return false;
  ctx.exclude = code;
  ctx.notes.push(
    f.share === 'all'
      ? `Focus day: the whole day goes to ${SUBJECT[code].short}. Reviews and other subjects due today move to the next days.`
      : `Focus day: most of the day (about ${Math.round(FOCUS_MOST * 100)} %) goes to ${SUBJECT[code].short}; the rest keeps the other subjects going.`,
  );
  return true;
}

/** Subjects that take you this much longer than the exam gives, from this many timed sets, get sets against the clock. */
export const TIMED_OVER = 1.15;
const TIMED_SETS = 3;
/** Questions seen in a subject before it is worth going against the clock. */
const TIMED_SEEN = 150;
export const TIMED_QUESTIONS = 20;

/**
 * Between the lessons and the mocks, one short set a day in the exam's own time, in a subject you are too slow in for it.
 * They take turns by the date, the slowest ones first in the round; only subjects you have done enough in.
 */
function timedSet(ctx: Ctx) {
  const { state, date } = ctx;
  if (!learnSwitches(state).pace || ctx.budget < 90) return;
  // today's is done: no second one in another subject
  const done = new Set(state.logs.filter((l) => l.date === date).map((l) => l.taskId));
  if (state.plans[date]?.tasks.some((t) => t.timed && done.has(t.id))) return;
  const h = logHabits(state);
  const slow = SUBJECTS.map((s) => s.code)
    .filter((c) => c !== ctx.exclude && !writtenSubjects(state, date).has(c) && (h.subjects.atplq?.[c]?.sets ?? 0) >= TIMED_SETS)
    .filter((c) => ctx.atplq.subjects[c].seen >= Math.min(TIMED_SEEN, 0.4 * ctx.atplq.subjects[c].total))
    .map((c) => ({ c, pace: learnedPace(state, c, 'atplq')! }))
    .filter((x) => x.pace >= TIMED_OVER)
    .sort((a, b) => b.pace - a.pace);
  if (!slow.length) return;
  const { c } = slow[daysBetween('2020-01-01', date) % slow.length];
  const seconds = (x: number) => `${Math.floor(x / 60)} min ${String(Math.round(x % 60)).padStart(2, '0')} s`;
  addTask(ctx, {
    bank: 'atplq',
    subject: c,
    mode: 'mixed',
    topics: wholeSubject(state, c, date),
    questions: TIMED_QUESTIONS,
    timed: true,
    reason: `Exam pace: a ${SUBJECT[c].short} question takes you about ${seconds(60 * minutesPerQuestion(state, c, 'atplq'))} with its explanation, the exam gives ${seconds(60 * examMinutesPerQuestion(c))}. A short set against the clock now, so the mocks do not run out of time.`,
  });
}

function standardDay(ctx: Ctx, sprint: boolean) {
  const focus = focusDayOf(ctx.state, ctx.date);
  if (focus) {
    if (focusPart(ctx, focus) && focus.share === 'all') return;
    if (!ctx.exclude)
      ctx.notes.push(`Focus day: ${SUBJECT[focus.subject].short} has nothing left to practise, so the day is planned as usual.`);
  }
  const cfg = reviewConfig(ctx.state.settings);
  const weak = Object.values(ctx.atplq.topics).some((m) => m.lastPractice && m.score != null && m.score < cfg.keepMark);
  // the share set for reviews; more while a topic is weak, less in the sprint where coverage comes first
  const cap = ctx.budget * Math.min(0.8, Math.max(0.15, cfg.share + (weak ? 0.15 : 0) - (sprint ? 0.1 : 0)));
  // after FreeTAS on a lesson, ATPLQ on it comes before the reviews, so it still gets its share of the day
  const afterLesson = lessonFreetas(ctx);
  if (afterLesson) todaysLessons(ctx, 0.45);
  ptDebrief(ctx);
  const pt = focusPT(ctx.state, ctx.date);
  if (pt)
    ctx.notes.push(
      `${pt.name} on ${fmtDate(pt.date)} (in ${daysBetween(ctx.date, pt.date)} days): ${pt.subjects.map((c) => SUBJECT[c].short).join(', ') || 'its subjects'} get more questions until then.`,
    );
  // FreeTAS only when a progress test needs it; then the reviews and ATPLQ on the lessons
  const win = windowOf(ctx);
  if (win) {
    ptNote(ctx, win);
    if (win.cumulative) ptCumulative(ctx, win, ctx.budget * ctx.state.settings.ptPrepShare);
    else ptFreetas(ctx, win, ctx.budget * ctx.state.settings.ptPrepShare);
  }
  reviewsFor(ctx, Math.min(cap, ctx.budget * 0.8));
  if (!afterLesson) todaysLessons(ctx, 0.6);
  if (sprint) timedSet(ctx);
  // a second pass hands minutes a subject could not use (few questions left) to the next ones
  for (let i = 0; i < 2 && ctx.budget >= 15; i++) if (!unseenFor(ctx, ctx.budget)) break;
  joinSmall(ctx);
  mixedFill(ctx);
  fillRest(ctx);
  lessonsFirst(ctx);
}

/** However much of the test is still open, this much of a prep day at most is FreeTAS: the LBA subjects keep a short review. */
export const PREP_MOST = 0.85;

/**
 * The share of a prep day for FreeTAS: your setting, or more when what the test still needs would not be done by then
 * (the questions not answered yet, with room for reviews; the open wrong answers when it asks all tests).
 */
function prepShare(ctx: Ctx, win: PtWindow): number {
  const { state, date } = ctx;
  const set = state.settings.ptPrepShare;
  let time = ctx.budget;
  for (let d = addDays(date, 1); d < win.pt.date; d = addDays(d, 1)) time += minutesAvailable(d, state);
  const need = win.cumulative
    ? win.pool.reduce((a, p) => a + p.wrong * minutesPerQuestion(state, p.subject, 'freetas', { topics: [p.topic], mode: 'wrong' }), 0)
    : win.need / (1 - PREP_REVIEW);
  return Math.max(set, Math.min(PREP_MOST, need / Math.max(1, time)));
}

function ptPrepDay(ctx: Ctx) {
  const win = windowOf(ctx)!;
  const pt = win.pt;
  // the last day belongs to the test alone: lessons and older tests wait
  const eve = isPtEve(ctx.date, phaseOf(ctx.date, ctx.state));
  if (!eve) {
    lessonFreetas(ctx);
    ptDebrief(ctx);
  }
  const share = eve ? 1 : prepShare(ctx, win);
  const ft = ctx.budget * share;
  ptNote(ctx, win);
  if (eve) ctx.notes.push(`Last day before ${pt.name}: only what it asks, and the evening stays free.`);
  else if (share >= ctx.state.settings.ptPrepShare + 0.05)
    ctx.notes.push(
      `More FreeTAS than usual today (${Math.round(share * 100)} % of the day): at your usual ${Math.round(ctx.state.settings.ptPrepShare * 100)} % you would not get through the test’s ${win.cumulative ? 'open wrong answers' : 'questions'} in time.`,
    );
  const before = ctx.budget;
  const subjects = [...new Set(win.pool.map((p) => p.subject))];
  if (win.cumulative) ptCumulative(ctx, win, ft);
  else {
    // the test's own questions: reviews and wrong answers on its topics, then the ones not answered yet
    reviewsFor(ctx, ft * PREP_REVIEW, 'freetas', subjects, new Set(win.pool.map((p) => p.topic)));
    const rest = ft - (before - ctx.budget);
    if (rest > 0) ptFreetas(ctx, win, rest);
  }
  // whatever FreeTAS could not use (all seen) goes to practice in the test's weakest subject
  const spent = before - ctx.budget;
  if (ft - spent >= 15 && subjects.length) {
    const c = [...subjects].sort((a, b) => (ctx.freetas.subjects[a].score ?? 101) - (ctx.freetas.subjects[b].score ?? 101))[0];
    const questions = qForMinutes(ctx, c, ft - spent, 'mixed', undefined, 'freetas');
    // fewer than ten are not worth a test of their own: the time goes to the sets there are, or to ATPLQ
    if (questions >= 10)
      addTask(ctx, {
        bank: 'freetas',
        subject: c,
        mode: 'mixed',
        topics: wholeSubject(ctx.state, c, ctx.date),
        questions,
        reason: `Practise ${SUBJECT[c].short} for ${pt.name}.`,
      });
  }
  if (ctx.budget >= 20) {
    const own = eve && subjects.length ? subjects : undefined;
    reviewsFor(ctx, ctx.budget * 0.6, 'atplq', own);
    unseenFor(ctx, ctx.budget, 'atplq', own);
  }
  topUp(ctx, win);
  lessonsFirst(ctx);
}

/** Minutes left on a prep day, too few for another set, go to the test's own new questions while there are some. */
function topUp(ctx: Ctx, win: PtWindow) {
  const own = new Map(win.pool.map((p) => [p.topic, p.left]));
  for (const t of ctx.tasks) {
    if (ctx.budget < 10) return;
    if (t.bank !== 'freetas' || t.mode !== 'unseen' || !t.more || !t.topics.every((x) => own.has(x))) continue;
    const per = t.minutes / t.questions;
    // only what is left in its own topics: `more` counts the whole subject
    const inTopics = t.topics.reduce((a, x) => a + own.get(x)!, 0) - t.questions;
    const n = Math.min(Math.floor(ctx.budget / per), t.more, Math.floor(inTopics));
    if (n < 1) continue;
    const minutes = Math.round(n * per);
    // the reason names how many of the questions left it takes
    t.reason = t.reason.replace(`(${t.questions} of the`, `(${t.questions + n} of the`);
    t.questions += n;
    t.minutes += minutes;
    t.more = t.more - n || undefined;
    t.steps = stepsFor(t, ctx.state.settings);
    ctx.budget -= minutes;
  }
}

/** The final checks are sized to fill this share of the days left, and one day gives them at most the second: the rest is for mocks and wrong answers. */
const FINAL_SHARE = 0.55;
const FINAL_MOST = 0.65;

/**
 * Questions for one final check: 100 where there is time, less when the subjects still to check would not all fit
 * before the LBA, but never less than one exam (or 20).
 */
export function finalCheckSize(code: SubjectCode, need: number, left: number): number {
  const least = Math.max(20, Math.ceil(SUBJECT[code].examQuestions / 5) * 5);
  return Math.min(100, Math.max(least, down5((100 * left) / Math.max(1, need))));
}

function mockDay(ctx: Ctx) {
  const { state, date } = ctx;
  const w = lbaWindow(state, date)!;
  // the subjects this sitting asks; those of a later one only when nothing says what this one asks
  const own = new Set(w.days.flatMap((e) => e.subjects));
  const codes = SUBJECTS.map((s) => s.code).filter((c) => !own.size || own.has(c));
  const examDayOf = (c: SubjectCode) => {
    const e = w.days.find((x) => x.subjects.includes(c));
    return e ? e.date : '9999';
  };
  // last 100 real exam questions, earliest exam day first
  const from = addDays(w.start, -state.settings.last100Days);
  if (date >= from) {
    const done = new Set(state.logs.filter((l) => l.mode === 'last100' && l.date >= from && l.date < date).map((l) => l.subject));
    const todo = codes.filter((c) => !done.has(c)).sort((a, b) => (examDayOf(a) < examDayOf(b) ? -1 : 1));
    // the days up to the exam eve, which stays light
    const days = Math.max(1, daysBetween(date, w.start) - 1);
    let left = 0;
    for (let i = 0; i < days; i++) left += minutesAvailable(addDays(date, i), state) * FINAL_SHARE;
    const need = todo.reduce((a, c) => a + examTime(c, 100), 0);
    // on the last day whatever is still open
    const most = ctx.budget * (days === 1 ? 1 : FINAL_MOST);
    let used = 0;
    for (const [i, c] of todo.slice(0, Math.ceil(todo.length / days)).entries()) {
      const questions = finalCheckSize(c, need, left);
      // timed like the exam, so it takes the exam's time per question, not your pace with the explanations
      const minutes = examTime(c, questions);
      // the first one always, unless you gave the day less time; more only while they fit (the rest move to the next days)
      if (i > 0 ? used + minutes > most : state.settings.dayMinutes?.[date] != null && minutes > ctx.budget) break;
      used += minutes;
      addTask(ctx, {
        bank: 'atplq',
        subject: c,
        mode: 'last100',
        topics: [],
        questions,
        minutes,
        reason: `Final check before the LBA (${SUBJECT[c].short} on ${examDayOf(c) === '9999' ? 'an LBA day' : fmtDate(examDayOf(c))}): the questions that came up most recently.`,
      });
    }
  }
  // mock exams: every subject once, then those furthest under the safe mark, then a second one for the others; never the same subject
  // two days in a row
  const need = (c: SubjectCode) => {
    const m = ctx.atplq.subjects[c];
    const last2 = m.mocks.slice(-2).map((x) => x.pct);
    const under = last2.length ? SAFE_MARK - last2.reduce((a, b) => a + b, 0) / last2.length : 0;
    return (
      ([5, 1.5][m.mocks.length] ?? 0) +
      Math.max(0, Math.min(2.5, under / 8)) +
      // one more mock teaches less than the last one did
      -0.4 * Math.max(0, m.mocks.length - 2) +
      (1 - m.seen / Math.max(1, m.total))
    );
  };
  const recent = (c: SubjectCode) =>
    ctx.tasks.some((t) => t.subject === c) || ctx.atplq.subjects[c].mocks.some((m) => daysBetween(m.date, date) <= 2);
  const pool = codes.filter((c) => !recent(c)).sort((a, b) => need(b) - need(a));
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
        ? `Last mock ${Math.round(ms.at(-1)!.pct)} %${ms.at(-1)!.pct < SAFE_MARK ? ', under your 85 % target' : ''}.${
            ms.at(-1)!.open ? ` ${ms.at(-1)!.open} left open: answer the quick ones first, flag the long ones, guess at the end.` : ''
          }`
        : 'No mock exam in this subject yet.',
    });
    mockMin += s.examMinutes;
  }
  // after the mocks: wrong answers in the weakest of today's subjects, then unseen where coverage is lowest
  const todays = [...new Set(ctx.tasks.map((t) => t.subject))];
  // the mocks done today say it best: then the one that went worst
  const taken = new Map<SubjectCode, number>();
  for (const l of state.logs)
    if (l.date === date && l.bank === 'atplq' && isExamMode(l.mode)) {
      const pct = examPct(l);
      if (pct != null) taken.set(l.subject, pct);
    }
  const w2 = (todays.length ? todays : [...codes]).sort(
    (a, b) => (taken.get(a) ?? 101) - (taken.get(b) ?? 101) || (ctx.atplq.subjects[a].score ?? 101) - (ctx.atplq.subjects[b].score ?? 101),
  )[0];
  if (ctx.budget >= 15 && w2)
    addTask(ctx, {
      bank: 'atplq',
      subject: w2,
      mode: 'wrong',
      topics: [],
      questions: Math.min(30, qForMinutes(ctx, w2, ctx.budget * 0.5, 'wrong')),
      reason: taken.has(w2)
        ? `Your lowest mock today (${Math.round(taken.get(w2)!)} %): its wrong answers while they are fresh.`
        : 'Wrong answers of your weakest subject today, while the mock is fresh.',
    });
  if (ctx.budget >= 15) unseenFor(ctx, ctx.budget);
}

function lbaDay(ctx: Ctx, asked: SubjectCode[], label: string) {
  // a light touch: up to 15 wrong answers in the weakest subjects of the next day, a quarter of an hour each and three at most
  const score = (c: SubjectCode) => ctx.atplq.subjects[c].score ?? 0;
  const next = [...asked].sort((a, b) => score(a) - score(b)).slice(0, Math.min(3, Math.max(1, Math.floor(ctx.budget / 15))));
  for (const [i, c] of next.entries())
    addTask(ctx, {
      bank: 'atplq',
      subject: c,
      mode: 'wrong',
      topics: [],
      questions: Math.min(15, qForMinutes(ctx, c, ctx.budget / (next.length - i), 'wrong')),
      reason: `${label}: ${LIGHT}`,
    });
}

/* ---------- time of day ---------- */

/** New questions, sets after a lesson and weak topics: what needs a clear head. */
function hardSets(ctx: Ctx): (t: Task) => boolean {
  const keep = ctx.state.settings.review?.keepMark ?? 75;
  const ids = new Set(logHabits(ctx.state).hard.map((t) => t.id));
  return (t) =>
    t.mode === 'unseen' ||
    t.mode === 'afterLesson' ||
    t.topics.some((id) => {
      const m = (t.bank === 'atplq' ? ctx.atplq : ctx.freetas).topics[id];
      return ids.has(id) || (m?.score != null && m.score < keep);
    });
}

/** On a day longer than you stay sharp: new and hard topics first, what you know already after them. */
function sharpFirst(ctx: Ctx) {
  const s = stamina(ctx.state);
  if (!s || ctx.tasks.reduce((a, t) => a + t.minutes, 0) <= s.after) return;
  const hard = hardSets(ctx);
  const order = [...ctx.tasks.filter(hard), ...ctx.tasks.filter((t) => !hard(t))];
  if (order.every((t, i) => t === ctx.tasks[i])) return;
  ctx.tasks = order;
  ctx.notes.push(
    `Learned from you: after about ${fmtMinutes(s.after)} of study a day your score falls by ${s.drop} %, so new and hard topics come first.`,
  );
}

/**
 * Hard work at the time of day you score best: new questions, sets after a lesson and weak topics there,
 * reviews and the rest at your other usual times. The school's sets right after a lesson stay first.
 */
function byTimeOfDay(ctx: Ctx) {
  const { state, date } = ctx;
  if (!ctx.tasks.length || !learnSwitches(state).timeOfDay) return;
  const h = logHabits(state);
  if (!h.best || h.average == null) return sharpFirst(ctx);
  const pctOf = (p: DayPart) => h.parts.find((x) => x.part === p)?.pct ?? 0;
  // before school only if the lessons leave the morning free
  const school = state.timetable.some((e) => e.date === date && isLesson(e) && (!e.start || e.start < '12:00'));
  const usable = (p: DayPart) => !(school && p === 'morning');
  const order = [...new Set([h.best, ...h.usual])].filter(usable).sort((a, b) => pctOf(b) - pctOf(a));
  const best = order[0];
  if (!best) return sharpFirst(ctx);
  const other = order[1] ?? best;
  const hard = hardSets(ctx);
  ctx.tasks.forEach((t) => (t.when = hard(t) ? best : other));
  ctx.tasks.sort((a, b) => DAY_PARTS.indexOf(a.when!) - DAY_PARTS.indexOf(b.when!));
  if (ctx.tasks.some((t) => t.when === best))
    ctx.notes.push(
      `Learned from you: you score best in the ${DAY_PART_LABEL[best].toLowerCase()} (${Math.round(pctOf(best))} % against ${Math.round(h.average)} % on average), so new and hard topics go there.`,
    );
}

/* ---------- entry points ---------- */

/** The day plan's note on catching up, so the page can tell it elsewhere (Today's comeback callout). */
export const CATCH_UP_NOTE = 'Catching up:';
export const isCatchUpNote = (note: string) => note.startsWith(CATCH_UP_NOTE);

/** How far back missed study time is looked for. */
export const CATCH_UP_DAYS = 7;
/** Missed time under this is not worth catching up. */
const CATCH_UP_MIN = 45;
/** At most this share of a day is added, and the missed time is spread over about this many days. */
const CATCH_UP_SHARE = 0.25;
const CATCH_UP_SPREAD = 4;

export interface CatchUp {
  /** Study time the last days left undone, net of what you did on top of the plan since. */
  missed: number;
  /** Minutes added to this day. */
  extra: number;
}

/**
 * Time missed days left undone (days with a planned time and nothing done), less what you did on top of
 * the plan since, and the part of it this day takes on: spread over the next days, at most a quarter of
 * the day. Only once you log results, so a new user is not "behind". What a past day planned is its
 * saved plan, else your usual time for it.
 */
export function catchUpFor(state: PlannerState, date: ISODate, budget: number): CatchUp | null {
  if (!learnSwitches(state).catchUp || budget <= 0) return null;
  const from = addDays(date, -CATCH_UP_DAYS);
  const first = state.logs.reduce<string | null>((a, l) => (!a || l.date < a ? l.date : a), null);
  if (!first || !state.logs.some((l) => l.date >= addDays(date, -14) && l.date < date)) return null;
  let net = 0;
  for (let d = from > first ? from : first; d < date; d = addDays(d, 1)) {
    if (d < state.settings.planStart || state.settings.restDays.includes(d)) continue;
    const info = phaseOf(d, state);
    if (!['course', 'sprint', 'ptPrep'].includes(info.phase)) continue;
    // what you usually do on that weekday, so days you always do less do not count as missed
    const usual = Math.round(
      minutesAvailable(d, state, info) * (learnSwitches(state).weekdays ? Math.min(1, weekdayShare(state, d)?.share ?? 1) : 1),
    );
    const saved = state.plans[d];
    const planned = saved
      ? Math.min(
          usual,
          saved.tasks.reduce((a, t) => a + t.minutes, 0),
        )
      : usual;
    const done = state.logs
      .filter((l) => l.date === d && l.mode !== 'preview')
      .reduce((a, l) => a + (l.minutes ?? minutesFor(state, l)), 0);
    // a day with nothing done counts whole; a day with more than planned makes up for it. A day with only
    // part done counts neither way: results often reach the planner only in part
    net += done <= 0 ? planned : -Math.max(0, done - planned);
  }
  const missed = Math.round(net);
  if (missed < CATCH_UP_MIN) return null;
  const extra = Math.round(Math.min(missed / CATCH_UP_SPREAD, budget * CATCH_UP_SHARE) / 5) * 5;
  return extra >= 10 ? { missed, extra } : null;
}

/**
 * What you have had, in the prep days of a progress test: the school only asks what it taught, so a topic of the test's
 * pool that you practised counts as had even if nothing says so yet. One you said you have not had stays closed.
 */
function hadForTest(state: PlannerState, date: ISODate, model: Model): Had {
  const had = hadSoFar(state, date);
  const pt = progressTests(state).find((e) => e.date > date);
  if (!pt || !had.unsure.size) return had;
  for (const p of ptPool(state, pt, model))
    if (had.unsure.has(p.topic)) {
      had.unsure.delete(p.topic);
      had.closed.delete(p.topic);
    }
  return had;
}

/**
 * The plan for a day. `now` is the day it is: only the plan for today catches up on the last days (a day
 * further ahead, or one in the forecast, does not know yet what the days before it will leave undone).
 */
export function planDay(date: ISODate, state: PlannerState, extraLogs: ResultLog[] = [], now?: ISODate): DayPlan {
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
  const freetasAll = buildModel(state, date, 'freetas', extraLogs);
  const had = info.phase === 'ptPrep' ? hadForTest(state, date, freetasAll) : hadSoFar(state, date);
  const ctx: Ctx = {
    state,
    date,
    atplq: onlyHad(buildModel(state, date, 'atplq', extraLogs), had),
    freetas: onlyHad(freetasAll, had),
    freetasAll,
    had,
    tasks: [],
    notes: [],
    budget: Math.round(minutes * share),
    daysCache: new Map(),
    planned: new Map(),
  };
  if (setForDay && minutes > 0) ctx.notes.push(`You set ${fmtMinutes(minutes)} for this day; what does not fit goes to the next days.`);
  // the last days left time undone: a little more today, the rest on the next days
  const catchUp =
    now === date && (info.phase === 'course' || info.phase === 'sprint') && !setForDay && !state.settings.restDays.includes(date)
      ? catchUpFor(state, date, ctx.budget)
      : null;
  if (catchUp) {
    ctx.budget += catchUp.extra;
    ctx.notes.push(
      `${CATCH_UP_NOTE} about ${fmtMinutes(catchUp.missed)} from the last days stayed open, spread over the next days (+${fmtMinutes(catchUp.extra)} today).`,
    );
  }
  if (share !== 1 && !state.settings.restDays.includes(date))
    ctx.notes.push(
      share < 1
        ? `Learned from you: on ${WEEKDAY[week!.day]}s you usually do about ${Math.round(share * 100)} % of the plan, so ${fmtMinutes(ctx.budget)} is planned instead of ${fmtMinutes(minutes)}. Finish it and it grows again.`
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
      tasks: ctx.tasks.map((t) => withMix(withTests(t), state, date, ctx.atplq)),
      notes: ctx.notes,
      createdAt: new Date().toISOString(),
      ...(share !== 1 ? { learnedShare: share } : {}),
      ...(catchUp ? { catchUp: catchUp.extra } : {}),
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
      const first = lbaWindow(state, date)?.days[0];
      ctx.notes.push('Exam eve: only a light review. No new questions.');
      lbaDay(ctx, first?.subjects ?? [], 'Exam eve');
      return plan();
    }
    case 'mock':
      ctx.notes.push('Mock exam weeks: timed mocks, then your wrong answers.');
      if (focusDayOf(state, date)) ctx.notes.push('Focus day set, but the mock weeks follow their own plan.');
      mockDay(ctx);
      return plan();
    case 'ptPrep':
      if (focusDayOf(state, date)) ctx.notes.push('Focus day set, but this is a progress test prep day: it goes to the test.');
      ptPrepDay(ctx);
      return plan();
    case 'sprint':
      standardDay(ctx, true);
      return plan();
    default:
      standardDay(ctx, false);
      if (minutes > 0) noteUnknownTopics(ctx);
      if (!ctx.tasks.length && minutes > 0)
        ctx.notes.push('Nothing to practise yet: mark finished subjects on the Progress page, or add lessons in the Timetable.');
      return plan();
  }
}

/** Simulated results for a plan, used to forecast the next days. */
export function simulateLogs(plan: DayPlan, state: PlannerState, extra: ResultLog[]): SimLog[] {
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
      share: plannedShare(t),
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
    const logged = doneIds(state.logs, date, plan.tasks);
    sim.push(...simulateLogs({ ...plan, tasks: plan.tasks.filter((t) => !logged.has(t.id)) }, state, sim));
  }
  return out;
}

/** A set cut down to `minutes` (whole fives from 10 on), or null when fewer than 5 questions fit; mocks are never cut. */
function shrunk(t: Task, minutes: number, state: PlannerState): Task | null {
  if (t.mode === 'mock' || t.mode === 'last100' || t.questions <= 0) return null;
  const per = t.minutes / t.questions;
  let q = Math.floor(minutes / per);
  if (q >= 10) q = down5(q);
  if (q < 5) return null;
  const cut = { ...t, questions: q, minutes: Math.round(q * per), more: t.bank === 'freetas' ? (t.more ?? 0) + t.questions - q : t.more };
  return withTests({ ...cut, steps: stepsFor(cut, state.settings) });
}

/**
 * A started set without the topics that turn out not to be had: the others stay, and with none left the set ends
 * with the `answered` questions, so it counts as done.
 */
function onlyOpen(t: Task, had: Had, answered: number, state: PlannerState): Task {
  const topics = t.topics.filter((x) => !had.closed.has(x));
  const subtopics = t.subtopics?.filter((id) => !had.closed.has(id.slice(0, 6)) && (had.partial.get(id.slice(0, 6))?.includes(id) ?? true));
  if (topics.length === t.topics.length && subtopics?.length === t.subtopics?.length) return t;
  if (!topics.length) {
    const questions = Math.max(1, Math.min(t.questions, answered));
    return {
      ...t,
      questions,
      minutes: Math.round((t.minutes * questions) / t.questions),
      reason: 'Ended early: you have not had this topic yet. What you answered counts.',
    };
  }
  const next = { ...t, topics, subtopics: setSubtopics({ topics, subtopics: subtopics?.length ? subtopics : undefined }, had) };
  return { ...next, steps: stepsFor(next, state.settings, answered) };
}

/** The reason of a review with only these topics in it: "Spaced repetition: …. 021-09: …; 021-11: …." */
function whyOnly(reason: string, topics: string[]): string {
  const at = reason.search(/\b\d{3}-\d{2}: /);
  if (at < 0) return reason;
  const own = reason
    .slice(at)
    .replace(/\.$/, '')
    .split(/; (?=\d{3}-\d{2}: )/);
  return `${reason.slice(0, at)}${own.filter((x) => topics.includes(x.slice(0, 6))).join('; ')}.`;
}

/**
 * A review without the topics already reviewed today (another time chosen for the day puts topics together in new sets):
 * null when nothing is left of it.
 */
function notAgain(t: Task, kept: Task[], state: PlannerState, date: ISODate): Task | null {
  if (t.mode !== 'review' && t.mode !== 'afterLesson' && t.mode !== 'wrong') return t;
  const had = new Set(kept.filter((x) => x.bank === t.bank && x.mode === t.mode).flatMap((x) => x.topics));
  const topics = t.topics.filter((x) => !had.has(x));
  if (topics.length === t.topics.length) return t;
  if (!topics.length) return null;
  const questions = Math.max(5, down5((t.questions * topics.length) / t.topics.length));
  const next = {
    ...t,
    topics,
    subtopics: t.subtopics?.filter((x) => topics.includes(x.slice(0, 6))),
    questions,
    minutes: Math.round((t.minutes * questions) / t.questions),
    reason: whyOnly(t.reason, topics),
  };
  return withTests(withMix({ ...next, steps: stepsFor(next, state.settings) }, state, date));
}

const taskKey = (t: Task) => `${t.bank}|${t.subject}|${t.mode}|${t.topics.join()}${t.timed ? '|timed' : ''}`;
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
  // a set only started (test 1 of 2 read) still follows what you say you have had
  const half = old.tasks.some(
    (t) =>
      doneIds.has(t.id) &&
      !setDone(
        t,
        todays.filter((l) => l.taskId === t.id),
      ),
  );
  const had =
    half && fresh.phase === 'ptPrep'
      ? hadForTest(state, fresh.date, buildModel(state, fresh.date, 'freetas'))
      : hadSoFar(state, fresh.date);
  const ended = new Set<string>();
  const kept = old.tasks
    .filter((t) => doneIds.has(t.id))
    .map((t) => {
      const own = todays.filter((l) => l.taskId === t.id);
      if (setDone(t, own)) return t;
      const cut = onlyOpen(
        t,
        had,
        own.reduce((a, l) => a + l.questions, 0),
        state,
      );
      if (cut !== t && t.topics.every((x) => had.closed.has(x))) ended.add(t.id);
      return cut;
    });
  const keptKeys = new Set(kept.filter((t) => !ended.has(t.id)).map(taskKey));
  const outside = todays.filter((l) => !l.taskId || !doneIds.has(l.taskId)).reduce((a, l) => a + (l.minutes ?? minutesFor(state, l)), 0);
  let room =
    Math.round(fresh.minutesAvailable * (fresh.learnedShare ?? 1)) +
    (fresh.catchUp ?? 0) -
    kept.reduce((a, t) => a + t.minutes, 0) -
    Math.round(outside);
  const open: Task[] = [];
  for (const whole of fresh.tasks.filter((x) => !keptKeys.has(taskKey(x)))) {
    const t = notAgain(whole, kept, state, fresh.date);
    if (!t) continue;
    // a done set counts against the day: what no longer fits is cut to the time left, or left out
    if (kept.length + Math.round(outside) > 0 && t.minutes > room) {
      const cut = shrunk(t, room, state);
      if (cut) {
        open.push(cut);
        room -= cut.minutes;
      }
      continue;
    }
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
  const removed = old.tasks.filter((t) => ended.has(t.id) || (!doneIds.has(t.id) && !now.has(taskKey(t)))).map(ref);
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
