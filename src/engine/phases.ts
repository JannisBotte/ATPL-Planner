import { addDays, daysBetween, weekday } from '../domain/dates';
import { isCumulativePt, ptPoolOf } from '../domain/freetasPts';
import { PASS_MARK, SUBJECT, SUBJECTS, topicById } from '../domain/syllabus';
import type { DayType, Exam, ISODate, Phase, PlannerState, ResultLog, Settings, SubjectCode, TimetableEntry } from '../domain/types';
import { partsByTopic } from './model';

const byDate = (a: Exam, b: Exam) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

/**
 * The subjects of an exam. When they are not known yet (none entered): a progress test takes the
 * subjects its question bank asks (most questions first), or for a test the bank does not know the ones taught since the test before it (from the timetable), else the ones in class now; an LBA
 * day takes every subject not set for another LBA day nor passed on an earlier one, so all of them are ready for the
 * first day and a later sitting asks what is still open.
 * The last progress test asks all the tests before it, so its subjects are known without entering them.
 */
export function examSubjects(state: PlannerState, exam: Exam): { subjects: SubjectCode[]; estimated: boolean } {
  if (exam.subjects.length) return { subjects: exam.subjects, estimated: false };
  if (exam.kind === 'lba') {
    const others = state.exams.filter((e) => e.kind === 'lba' && e.id !== exam.id).sort(byDate);
    const taken = new Set(others.flatMap((e) => e.subjects));
    for (const e of others.filter((x) => x.endDate < exam.date))
      for (const [c, pct] of Object.entries(e.scores ?? {}) as [SubjectCode, number][])
        if (pct >= PASS_MARK) taken.add(c);
        else if (!others.some((x) => x.endDate >= exam.date && x.subjects.includes(c))) taken.delete(c);
    return { subjects: SUBJECTS.map((x) => x.code).filter((c) => !taken.has(c)), estimated: true };
  }
  if (isCumulativePt(exam.name)) {
    const asked = new Set(Object.keys(ptPoolOf(exam.name) ?? {}).map((t) => t.slice(0, 3)));
    return { subjects: SUBJECTS.map((x) => x.code).filter((c) => asked.has(c)), estimated: false };
  }
  // the school's bank has this test's questions: their subjects say more than the lessons before it
  const pool = Object.entries(ptPoolOf(exam.name) ?? {});
  if (pool.length) {
    const n = new Map<SubjectCode, number>();
    for (const [topic, q] of pool) {
      const c = topic.slice(0, 3) as SubjectCode;
      n.set(c, (n.get(c) ?? 0) + q);
    }
    return { subjects: [...n.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c), estimated: true };
  }
  const before = state.exams
    .filter((e) => e.kind === 'pt' && e.id !== exam.id && e.endDate < exam.date)
    .sort(byDate)
    .at(-1);
  const from = before ? before.endDate : addDays(exam.date, -84);
  const count = new Map<SubjectCode, number>();
  for (const e of state.timetable)
    if (isLesson(e) && e.subject && e.date > from && e.date < exam.date) count.set(e.subject, (count.get(e.subject) ?? 0) + 1);
  let subjects = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  if (!subjects.length) subjects = SUBJECTS.map((x) => x.code).filter((c) => state.subjectStatus[c] === 'inClass');
  return { subjects, estimated: true };
}

/** The exam with its subjects filled in where they are not known yet. */
export const withSubjects = (state: PlannerState, e: Exam): Exam =>
  e.subjects.length ? e : { ...e, subjects: examSubjects(state, e).subjects };

/** One go at the LBA: exam days close together. Subjects can be spread over several, and a resit is one more. */
export interface Sitting {
  start: ISODate;
  end: ISODate;
  /** Its exam days, with their subjects filled in. */
  days: Exam[];
}

/** LBA days further apart than this belong to different sittings. */
export const SITTING_GAP = 4;

const LBA = new WeakMap<Exam[], { exams: Exam[]; sittings: Sitting[]; written: Map<ISODate, Set<SubjectCode>> }>();

/** The LBA days, kept while the exams stand (asked for thousands of times while planning). */
function lbaOf(state: PlannerState) {
  const known = LBA.get(state.exams);
  if (known) return known;
  const exams = state.exams
    .filter((e) => e.kind === 'lba')
    .map((e) => withSubjects(state, e))
    .sort(byDate);
  const sittings: Sitting[] = [];
  for (const e of exams) {
    const last = sittings.at(-1);
    if (!last || daysBetween(last.end, e.date) > SITTING_GAP) sittings.push({ start: e.date, end: e.endDate, days: [e] });
    else {
      last.days.push(e);
      if (e.endDate > last.end) last.end = e.endDate;
    }
  }
  const v = { exams, sittings, written: new Map<ISODate, Set<SubjectCode>>() };
  LBA.set(state.exams, v);
  return v;
}

export const lbaExams = (state: PlannerState) => lbaOf(state).exams;
export const lbaSittings = (state: PlannerState) => lbaOf(state).sittings;

/** Subjects the LBA has asked by a date and does not ask again: behind you, so nothing is planned in them. */
export function writtenSubjects(state: PlannerState, date: ISODate): Set<SubjectCode> {
  const { exams, written } = lbaOf(state);
  let v = written.get(date);
  if (!v) {
    const ahead = exams.filter((e) => e.endDate >= date).flatMap((e) => e.subjects);
    v = new Set(ahead.length ? exams.filter((e) => e.endDate < date).flatMap((e) => e.subjects) : []);
    for (const c of ahead) v.delete(c);
    written.set(date, v);
  }
  return v;
}

const PTS = new WeakMap<Exam[], WeakMap<TimetableEntry[], WeakMap<object, Exam[]>>>();

/**
 * The progress tests by date, with their subjects filled in. Asked for thousands of times while planning:
 * kept while the exams, the timetable and the subject statuses stand (the store replaces them on a change).
 */
export function progressTests(state: PlannerState): Exam[] {
  let a = PTS.get(state.exams);
  if (!a) PTS.set(state.exams, (a = new WeakMap()));
  let b = a.get(state.timetable);
  if (!b) a.set(state.timetable, (b = new WeakMap()));
  let v = b.get(state.subjectStatus);
  if (!v)
    b.set(
      state.subjectStatus,
      (v = state.exams
        .filter((e) => e.kind === 'pt')
        .map((e) => withSubjects(state, e))
        .sort(byDate)),
    );
  return v;
}

/** The LBA sitting that is on or comes next on a date, or the last one when all are over. */
export function lbaWindow(state: PlannerState, date: ISODate): Sitting | null {
  const l = lbaSittings(state);
  return l.find((x) => x.end >= date) ?? l.at(-1) ?? null;
}

/** The first day of the mock weeks before the sitting that comes next on a date. */
export const mockStart = (state: PlannerState, date: ISODate) => {
  const w = lbaWindow(state, date);
  return w ? addDays(w.start, -state.settings.mockDays) : null;
};

export interface PhaseInfo {
  phase: Phase;
  exam?: Exam;
  /** For LBA days: 1-based day of the exam window. */
  examDay?: number;
}

export function phaseOf(date: ISODate, state: PlannerState): PhaseInfo {
  const w = lbaWindow(state, date);
  if (w) {
    if (date > w.end) return { phase: 'after' };
    if (date >= w.start) {
      const exam = lbaExams(state).find((e) => date >= e.date && date <= e.endDate);
      return { phase: 'lba', exam, examDay: daysBetween(w.start, date) + 1 };
    }
    if (date === addDays(w.start, -1)) return { phase: 'eve' };
    if (date >= addDays(w.start, -state.settings.mockDays)) return { phase: 'mock' };
  }
  if (date < state.settings.planStart) return { phase: 'before' };
  for (const pt of progressTests(state)) {
    if (date >= pt.date && date <= pt.endDate) return { phase: 'pt', exam: pt };
    if (pt.prepDays > 0 && date >= addDays(pt.date, -pt.prepDays) && date < pt.date) return { phase: 'ptPrep', exam: pt };
  }
  if (date > state.settings.courseEnd) return { phase: 'sprint' };
  return { phase: 'course' };
}

/** The most study time planned on the last day before a progress test, so the evening stays free; the prep days before take more. */
export const PT_EVE = 240;
/** The last prep day before a progress test. */
export const isPtEve = (date: ISODate, info: PhaseInfo): boolean => info.phase === 'ptPrep' && info.exam?.date === addDays(date, 1);

export const entriesOn = (state: PlannerState, date: ISODate): TimetableEntry[] => state.timetable.filter((e) => e.date === date);
export const isLesson = (e: TimetableEntry) => e.kind === 'class' || e.kind === 'selfStudy';

/** School day, day off, or a full study day without school. */
export function dayTypeOf(date: ISODate, state: PlannerState, info = phaseOf(date, state)): DayType {
  const { phase, exam } = info;
  if (phase === 'sprint' || phase === 'mock' || phase === 'eve' || phase === 'lba' || phase === 'after') return 'study';
  const es = entriesOn(state, date);
  if (phase === 'ptPrep' && exam?.noSchoolDuringPrep && !es.some(isLesson)) return 'study';
  if (es.some(isLesson)) return 'school';
  if (es.some((e) => e.kind === 'free' || e.kind === 'holiday')) return 'off';
  return state.settings.weekendDays.includes(weekday(date)) ? 'off' : 'school';
}

const toMin = (t?: string) => (t && /^\d{1,2}:\d{2}$/.test(t) ? +t.split(':')[0] * 60 + +t.split(':')[1] : null);

/** Minutes spent in class on a date, from lesson times (overlaps counted once); null when no times are known. */
export function classMinutes(state: PlannerState, date: ISODate): number | null {
  const iv = entriesOn(state, date)
    .filter((e) => e.kind === 'class')
    .map((e) => [toMin(e.start), toMin(e.end)] as const)
    .filter((x): x is [number, number] => x[0] != null && x[1] != null && x[1] > x[0])
    .sort((a, b) => a[0] - b[0]);
  if (!iv.length) return null;
  let total = 0;
  let [s, e] = iv[0];
  for (const [a, b] of iv.slice(1)) {
    if (a > e) {
      total += e - s;
      [s, e] = [a, b];
    } else e = Math.max(e, b);
  }
  return total + e - s;
}

/** A full school day (6 h in class or more) leaves the school-day minutes; shorter days leave more, up to a day off. */
export const FULL_SCHOOL_DAY = 360;

export function minutesAvailable(date: ISODate, state: PlannerState, info = phaseOf(date, state)): number {
  const s: Settings = state.settings;
  if (s.restDays.includes(date)) return 0;
  if (info.phase === 'before' || info.phase === 'after' || info.phase === 'pt') return 0;
  // a time set for this day alone wins over the day's usual time
  const set = s.dayMinutes?.[date];
  if (set != null) return Math.max(0, Math.round(set));
  return usualMinutes(date, state, info);
}

/** The study time a day gets from the settings, without a time set for that day alone. */
export function usualMinutes(date: ISODate, state: PlannerState, info = phaseOf(date, state)): number {
  const s: Settings = state.settings;
  if (s.restDays.includes(date)) return 0;
  if (info.phase === 'before' || info.phase === 'after' || info.phase === 'pt') return 0;
  const type = dayTypeOf(date, state, info);
  let base = s.dayProfiles[type];
  const cls = type === 'school' ? classMinutes(state, date) : null;
  if (cls != null) {
    const { school, off } = s.dayProfiles;
    base = Math.round(off - Math.max(0, off - school) * Math.min(1, cls / FULL_SCHOOL_DAY));
  }
  if (info.phase === 'eve') return Math.min(base, 45);
  if (isPtEve(date, info)) return Math.min(base, PT_EVE);
  if (info.phase === 'lba') return Math.min(base, 30);
  return base;
}

/** Whether lesson topics may be guessed from the lesson order (only to show them or for a short read). */
export interface TopicOpts {
  estimate?: boolean;
}

/** Topics of a day's lessons (class or self-study): those you set, or also guessed ones with `estimate`. */
export function lessonTopicsOn(state: PlannerState, date: ISODate, o: TopicOpts = {}): { topic: string; entry: TimetableEntry }[] {
  const out: { topic: string; entry: TimetableEntry }[] = [];
  for (const e of entriesOn(state, date).filter(isLesson))
    for (const t of topicsOf(state, e, o)) if (!out.some((x) => x.topic === t)) out.push({ topic: t, entry: e });
  return out;
}

/**
 * A subject's block before its next progress test is over: it had lessons, and none is left before
 * that test (or none at all when no test is ahead). The lesson on `date` itself counts as done.
 */
export function blockDone(state: PlannerState, code: SubjectCode, date: ISODate): { pt: Exam | null; last: ISODate } | null {
  const lessons = state.timetable.filter((e) => e.kind === 'class' && e.subject === code);
  const past = lessons.filter((e) => e.date <= date);
  if (!past.length) return null;
  const pt =
    state.exams
      .filter((e) => e.kind === 'pt' && e.date > date)
      .map((e) => withSubjects(state, e))
      .filter((e) => e.subjects.includes(code))
      .sort(byDate)[0] ?? null;
  if (lessons.some((e) => e.date > date && (!pt || e.date < pt.date))) return null;
  const last = past.reduce((m, e) => (e.date > m ? e.date : m), past[0].date);
  return { pt, last };
}

/** The next exam (PT or LBA) on or after a date that includes the subject. */
export function nextExamFor(state: PlannerState, code: SubjectCode, date: ISODate): Exam | null {
  return (
    state.exams
      .filter((e) => e.endDate >= date)
      .map((e) => withSubjects(state, e))
      .filter((e) => e.subjects.includes(code))
      .sort(byDate)[0] ?? null
  );
}

/** Subject status on a date: an explicit status, or "in class" from its first lesson in the timetable. */
export function subjectStatusOn(state: PlannerState, code: SubjectCode, date: ISODate) {
  const st = state.subjectStatus[code] ?? 'notStarted';
  if (st !== 'notStarted') return st;
  return state.timetable.some((e) => isLesson(e) && e.subject === code && e.date <= date) ? 'inClass' : 'notStarted';
}

const ESTIMATES = new WeakMap<TimetableEntry[], Map<string, string[]>>();

/**
 * Topics of class lessons that don't name any (an imported calendar often has only the subject):
 * the course is assumed to go through the syllabus in order, each lesson covering an equal share
 * of the subject's exam weight: lesson i of n covers the topics that overlap [i/n, (i+1)/n) of it.
 */
export function estimatedTopics(state: PlannerState): Map<string, string[]> {
  const cached = ESTIMATES.get(state.timetable);
  if (cached) return cached;
  const out = new Map<string, string[]>();
  const bySubject = new Map<string, TimetableEntry[]>();
  for (const e of state.timetable) if (e.kind === 'class' && e.subject) bySubject.set(e.subject, [...(bySubject.get(e.subject) ?? []), e]);
  for (const [code, lessons] of bySubject) {
    if (lessons.every((e) => e.topics?.length)) continue;
    lessons.sort((a, b) => (a.date + (a.start ?? '') < b.date + (b.start ?? '') ? -1 : 1));
    const topics = SUBJECT[code as keyof typeof SUBJECT].topics;
    const W = topics.reduce((a, t) => a + t.weight, 0);
    const starts: number[] = [];
    topics.reduce((a, t) => (starts.push(a), a + t.weight), 0);
    // lesson i covers the share [i/n, (i+1)/n) of the weight: every topic that overlaps it
    lessons.forEach((e, i) => {
      if (e.topics?.length) return;
      const lo = (i / lessons.length) * W;
      const hi = ((i + 1) / lessons.length) * W;
      const ids = topics.filter((t, j) => starts[j] < hi - 1e-9 && starts[j] + t.weight > lo + 1e-9).map((t) => t.id);
      if (ids.length) out.set(e.id, ids);
    });
  }
  ESTIMATES.set(state.timetable, out);
  return out;
}

/** The topics of a lesson as you set them (none when not set), or with `estimate` guessed from the lesson order. */
export const topicsOf = (state: PlannerState, e: TimetableEntry, o: TopicOpts = {}): string[] =>
  e.topics?.length ? e.topics : o.estimate ? (estimatedTopics(state).get(e.id) ?? []) : [];

/** Topics taught by a date: from timetable lessons whose topics you set (or guessed ones with `estimate`). */
export function taughtTopics(state: PlannerState, date: ISODate, o: TopicOpts = {}): Map<string, ISODate> {
  const m = new Map<string, ISODate>();
  for (const e of state.timetable)
    if (isLesson(e) && e.date <= date) for (const t of topicsOf(state, e, o)) if (!m.has(t) || e.date > m.get(t)!) m.set(t, e.date);
  return m;
}

/** Phases in which the lessons are over, so every topic is open. */
export const LESSONS_OVER: Phase[] = ['sprint', 'mock', 'eve', 'lba', 'after'];

/** Whether only the topics had in class are open in a subject on a date (in class, and lessons still going on). */
export const onlyTaught = (state: PlannerState, code: SubjectCode, date: ISODate) =>
  subjectStatusOn(state, code, date) === 'inClass' && !LESSONS_OVER.includes(phaseOf(date, state).phase);

/** What of a subject in class you have had, where that is not simply whole topics. */
export interface Had {
  /** Topics nothing is planned on: those you unticked as not had yet, the unsure ones, and subjects the LBA is done with. */
  closed: Set<string>;
  /** Practised, but nothing says class covered them: only a set of the planner's own or a broad test. You are asked. */
  unsure: Set<string>;
  /** Topics had in part, with the subtopics had. */
  partial: Map<string, string[]>;
}

/** A test over more topics than this says nothing about which of them class covered. */
const OWN_TOPICS = 3;
const OWN_QUESTIONS = 5;
const PRACTISED = new WeakMap<ResultLog[], { any: Map<string, ISODate>; own: Map<string, ISODate> }>();

/**
 * The topics your results name, each with its first day. `own`: only tests you chose yourself on a few topics, which
 * is a sign you have had them. A set of the planner's is none (it would confirm its own mistake), nor is a broad test
 * or a preview; a result on a whole subject names no topic.
 */
export function practice(logs: ResultLog[]): { any: Map<string, ISODate>; own: Map<string, ISODate> } {
  const cached = PRACTISED.get(logs);
  if (cached) return cached;
  // one test can be saved as several results, one per topic
  const tests = new Map<string, { date: ISODate; planned: boolean; topics: Map<string, number> }>();
  for (const l of logs) {
    if (l.mode === 'preview' || !l.questions) continue;
    const key = l.at ? [l.date, l.bank, l.subject, l.at, l.name].join('|') : l.id;
    const test = tests.get(key) ?? { date: l.date, planned: false, topics: new Map<string, number>() };
    if (l.taskId || l.mode === 'mock' || l.mode === 'last100') test.planned = true;
    const parts = partsByTopic(l);
    for (const t of new Set([...(parts?.keys() ?? []), ...l.topics]))
      test.topics.set(t, (test.topics.get(t) ?? 0) + (parts?.get(t)?.questions ?? l.questions / Math.max(1, l.topics.length)));
    tests.set(key, test);
  }
  const out = { any: new Map<string, ISODate>(), own: new Map<string, ISODate>() };
  const first = (m: Map<string, ISODate>, t: string, d: ISODate) => !(m.get(t)! <= d) && m.set(t, d);
  for (const { date, planned, topics } of tests.values())
    for (const [t, q] of topics) {
      first(out.any, t, date);
      if (!planned && topics.size <= OWN_TOPICS && q >= OWN_QUESTIONS) first(out.own, t, date);
    }
  PRACTISED.set(logs, out);
  return out;
}

/** The subtopics of a topic, or the topic itself when the syllabus names none. */
const subsOf = (topic: string) => {
  const ids = topicById(topic)?.topic.subtopics.map((x) => x.id) ?? [];
  return ids.length ? ids : [topic];
};
/** The subtopics a lesson covered of one of its topics: those you narrowed it down to, else all. */
const lessonSubs = (e: TimetableEntry, topic: string) => {
  const own = e.subtopics?.filter((x) => x.startsWith(`${topic}-`)) ?? [];
  return own.length ? own : subsOf(topic);
};

/**
 * Topics had in part or not yet, in subjects in class: from the topics and subtopics you set on lessons, and from
 * what you ticked or unticked on Progress. A lesson after the day you unticked something opens it again.
 */
export function hadSoFar(state: PlannerState, date: ISODate): Had {
  const had: Had = { closed: new Set(), unsure: new Set(), partial: new Map() };
  for (const c of writtenSubjects(state, date)) for (const t of SUBJECT[c].topics) had.closed.add(t.id);
  const ticked = state.settings.taughtTopics ?? {};
  const not = state.settings.notTaught ?? {};
  const lessons = state.timetable.filter((e) => isLesson(e) && e.date <= date && e.topics?.length);
  const topics = new Set([...Object.keys(ticked), ...Object.keys(not)].map((id) => id.slice(0, 6)));
  for (const e of lessons) if (e.subtopics?.length) for (const t of e.topics!) topics.add(t);
  for (const t of topics) {
    if (!topicById(t) || !onlyTaught(state, t.slice(0, 3) as SubjectCode, date)) continue;
    const of = lessons.filter((e) => e.topics!.includes(t));
    let unticked = false;
    const all = subsOf(t);
    const open = all.filter((x) => {
      const lesson = of.filter((e) => lessonSubs(e, t).includes(x)).reduce((a, e) => (e.date > a ? e.date : a), '');
      const since = not[x] ?? not[t];
      if (since && since <= date && !(lesson > since)) {
        unticked = true;
        return false;
      }
      return !!lesson || ticked[x] <= date || ticked[t] <= date;
    });
    if (open.length === all.length) continue;
    if (open.length) had.partial.set(t, open);
    else if (unticked) had.closed.add(t);
  }
  // practised, with no lesson, tick or test of your own to say it was had
  const { any, own } = practice(state.logs);
  const taught = new Set(lessons.flatMap((e) => e.topics!));
  for (const [t, since] of any) {
    if (since > date || topics.has(t) || taught.has(t) || own.get(t)! <= date) continue;
    if (!topicById(t) || !onlyTaught(state, t.slice(0, 3) as SubjectCode, date)) continue;
    had.closed.add(t);
    had.unsure.add(t);
  }
  return had;
}

/** Days back a lesson without topics is still asked about. */
export const LESSON_ASK_DAYS = 14;
export const lessonAskId = (e: Pick<TimetableEntry, 'id'>) => `lesson:${e.id}`;

/** Past lessons that do not say what they covered, in subjects where that decides the plan, the latest first. */
export function lessonsToSet(state: PlannerState, date: ISODate): TimetableEntry[] {
  const asked = new Set(state.settings.asked ?? []);
  return state.timetable
    .filter(
      (e) =>
        e.kind === 'class' &&
        !!e.subject &&
        !e.topics?.length &&
        e.date < date &&
        e.date >= addDays(date, -LESSON_ASK_DAYS) &&
        !asked.has(lessonAskId(e)) &&
        onlyTaught(state, e.subject, date),
    )
    .sort((a, b) => (a.date + (a.start ?? '') > b.date + (b.start ?? '') ? -1 : 1));
}

/** Topics to offer first for a lesson, only to choose from: those of the lesson before it, then the next ones not had. */
export function likelyTopics(state: PlannerState, e: TimetableEntry, n = 4): string[] {
  if (!e.subject) return [];
  const all = SUBJECT[e.subject].topics.map((t) => t.id);
  const before = state.timetable
    .filter((x) => isLesson(x) && x.subject === e.subject && x.topics?.length && x.date <= e.date)
    .sort((a, b) => (a.date + (a.start ?? '') > b.date + (b.start ?? '') ? -1 : 1))[0];
  const last = before?.topics ?? [];
  const taught = taughtTopics(state, e.date);
  const ticked = state.settings.taughtTopics ?? {};
  const from = Math.max(-1, ...last.map((t) => all.indexOf(t)));
  const next = [...all.slice(from + 1), ...all.slice(0, from + 1)].filter((t) => !taught.has(t) && !ticked[t]);
  return [...new Set([...last, ...next])].slice(0, n);
}

/** The topics nothing is planned on: not had yet, or not known. */
export const notHadYet = (state: PlannerState, date: ISODate): Set<string> => hadSoFar(state, date).closed;

/** The subtopics to name on a set, so that it asks nothing of a topic had only in part. */
export function setSubtopics(t: { topics: string[]; subtopics?: string[] }, had: Had): string[] | undefined {
  if (!t.topics.some((x) => had.partial.has(x))) return t.subtopics;
  return t.topics.flatMap((x) => {
    const own = t.subtopics?.filter((id) => id.startsWith(`${x}-`)) ?? [];
    return own.length ? own : (had.partial.get(x) ?? topicById(x)?.topic.subtopics.map((s) => s.id) ?? []);
  });
}

/**
 * Your ticks after you say what you have had of a topic: all of it, nothing, or some subtopics. Every subtopic is
 * then written down, so practice or an earlier lesson does not open the others.
 */
export function withHad(
  settings: Pick<Settings, 'taughtTopics' | 'notTaught'>,
  topic: string,
  subs: string[],
  date: ISODate,
): Pick<Settings, 'taughtTopics' | 'notTaught'> {
  const others = (r: Record<string, ISODate> = {}) => Object.fromEntries(Object.entries(r).filter(([id]) => id.slice(0, 6) !== topic));
  const taughtTopics = others(settings.taughtTopics);
  const notTaught = others(settings.notTaught);
  const all = subsOf(topic);
  const open = all.filter((x) => subs.includes(x));
  if (open.length === all.length) taughtTopics[topic] = date;
  else if (!open.length) notTaught[topic] = date;
  else for (const x of all) (open.includes(x) ? taughtTopics : notTaught)[x] = date;
  return { taughtTopics, notTaught };
}

/** Your ticks after a lesson was edited: what it newly covers, up to today, is no longer unticked. */
export function openedByLesson(
  settings: Pick<Settings, 'taughtTopics' | 'notTaught'>,
  before: TimetableEntry | undefined,
  e: TimetableEntry,
  now: ISODate,
): Pick<Settings, 'taughtTopics' | 'notTaught'> {
  const not = settings.notTaught;
  if (!not || !isLesson(e) || e.date > now) return {};
  const notTaught = { ...not };
  for (const t of e.topics ?? []) {
    const was = before?.topics?.includes(t) ? lessonSubs(before, t) : [];
    const added = lessonSubs(e, t).filter((x) => !was.includes(x));
    if (!added.length) continue;
    // a topic unticked as a whole: its other subtopics stay so
    if (notTaught[t]) {
      for (const x of subsOf(t)) notTaught[x] ??= notTaught[t];
      delete notTaught[t];
    }
    for (const x of added) delete notTaught[x];
  }
  return { notTaught };
}

/** What you have had of a topic, as its subtopics (the topic itself when it has none). `open`: the topic is open at all. */
export const hadSubs = (topic: string, open: boolean, had: Had) => (open ? (had.partial.get(topic) ?? subsOf(topic)) : []);

/** A stretch of the course on the timeline: lessons, PT prep, revision after the lessons, mock weeks, the LBA. */
export type SectionKind = 'course' | 'ptPrep' | 'sprint' | 'mock' | 'lba';
export interface TimelineSection {
  kind: SectionKind;
  from: ISODate;
  to: ISODate;
}
export interface TimelineMark {
  kind: 'pt' | 'lba';
  date: ISODate;
  /** The last day of a progress test that runs over several days. */
  endDate?: ISODate;
  name: string;
  /** What an LBA sitting asks, when there are several. */
  subjects?: SubjectCode[];
}
export interface Timeline {
  start: ISODate;
  end: ISODate;
  sections: TimelineSection[];
  marks: TimelineMark[];
}

const SECTION: Partial<Record<Phase, SectionKind>> = {
  course: 'course',
  ptPrep: 'ptPrep',
  pt: 'ptPrep',
  sprint: 'sprint',
  mock: 'mock',
  eve: 'mock',
  lba: 'lba',
};

/** The whole course from the plan start to the last LBA day (or the last exam or lesson day), in sections, with its exams. */
export function timeline(state: PlannerState): Timeline | null {
  const start = state.settings.planStart;
  const lba = lbaSittings(state);
  const last = [...state.exams.map((e) => e.endDate), state.settings.courseEnd]
    .filter((d): d is ISODate => !!d)
    .sort()
    .at(-1);
  if (!last || last <= start) return null;
  const sections: TimelineSection[] = [];
  for (let d = start; d <= last; d = addDays(d, 1)) {
    const kind = SECTION[phaseOf(d, state).phase];
    if (!kind) continue;
    const prev = sections.at(-1);
    if (prev && prev.kind === kind && prev.to === addDays(d, -1)) prev.to = d;
    else sections.push({ kind, from: d, to: d });
  }
  const marks: TimelineMark[] = [
    ...ptBlocks(state)
      .filter((b) => b.to >= start)
      .map((b) => ({ kind: 'pt' as const, date: b.from < start ? start : b.from, endDate: b.to, name: b.name })),
    ...lba.map((x, i) => ({
      kind: 'lba' as const,
      date: x.start,
      endDate: x.end,
      name: lba.length > 1 ? `LBA ${i + 1}` : 'LBA',
      ...(lba.length > 1 ? { subjects: [...new Set(x.days.flatMap((e) => e.subjects))] } : {}),
    })),
  ];
  return { start, end: last, sections, marks };
}

/**
 * The LBA as exam entries from one period: with the subjects of each day known, one entry per day that has
 * subjects ("LBA day 1", …); otherwise one entry over the whole period, whose subjects the plan guesses.
 */
export function lbaEntries(from: ISODate, to: ISODate, perDay: Record<ISODate, SubjectCode[]> | null, id: (i: number) => string): Exam[] {
  const end = to < from ? from : to;
  const set = perDay ? Object.keys(perDay).filter((d) => d >= from && d <= end && perDay[d].length) : [];
  if (!set.length) return [{ id: id(0), kind: 'lba', name: 'LBA', date: from, endDate: end, subjects: [], prepDays: 0 }];
  // weekdays without subjects stay exam days whose subjects the plan guesses; a weekend day only with subjects
  const days: ISODate[] = [];
  for (let d = from; d <= end; d = addDays(d, 1)) if (perDay![d]?.length || (weekday(d) !== 0 && weekday(d) !== 6)) days.push(d);
  return days.map((d, i) => ({
    id: id(i),
    kind: 'lba',
    name: `LBA day ${i + 1}`,
    date: d,
    endDate: d,
    subjects: [...(perDay![d] ?? [])],
    prepDays: 0,
  }));
}

/** One LBA sitting read back as a period, with the subjects of each day where they are set. */
export interface LbaPeriod {
  from: ISODate;
  to: ISODate;
  perDay: Record<ISODate, SubjectCode[]>;
  /** Its exam entries as they are saved. */
  days: Exam[];
}

export const lbaPeriods = (state: PlannerState): LbaPeriod[] =>
  lbaSittings(state).map((x) => {
    const days = x.days.map((d) => state.exams.find((e) => e.id === d.id) ?? d);
    const perDay: Record<ISODate, SubjectCode[]> = {};
    for (const e of days)
      if (e.subjects.length) for (let d = e.date; d <= e.endDate; d = addDays(d, 1)) perDay[d] = [...(perDay[d] ?? []), ...e.subjects];
    return { from: x.start, to: x.end, perDay, days };
  });

/** A progress test as one exam: its days (one exam entry each, as the timetable import makes them) taken together. */
export interface PtBlock {
  name: string;
  from: ISODate;
  to: ISODate;
  days: Exam[];
  /** All the days' subjects, in order (guessed where a day has none set). */
  subjects: SubjectCode[];
  /** Whether some day's subjects are guessed. */
  guessed: boolean;
}

/** Days of one progress test lie at most this many days apart. */
const PT_GAP = 3;

const PT_NAME = /^(pt|progress test)\s*\d+/i;

function blockName(names: string[]): string {
  const tag = names.map((n) => n.trim().match(PT_NAME)?.[0]);
  if (tag[0] && tag.every((t) => t && t.replace(/\s+/g, '').toLowerCase() === tag[0]!.replace(/\s+/g, '').toLowerCase())) return tag[0];
  let pre = names[0];
  for (const n of names) while (!n.startsWith(pre)) pre = pre.slice(0, -1);
  pre = pre.replace(/[\s\-–:·,/(]+$/, '');
  return pre.length >= 2 ? pre : names[0];
}

/** The progress tests in blocks: days at most three days apart are one test (PT 6 on Monday to Wednesday). */
export function ptBlocks(state: PlannerState): PtBlock[] {
  const blocks: PtBlock[] = [];
  const set = new Map(state.exams.map((e) => [e.id, e.subjects.length > 0]));
  for (const e of progressTests(state)) {
    const b = blocks.at(-1);
    if (b && daysBetween(b.to, e.date) <= PT_GAP) {
      b.days.push(e);
      if (e.endDate > b.to) b.to = e.endDate;
    } else blocks.push({ name: '', from: e.date, to: e.endDate, days: [e], subjects: [], guessed: false });
  }
  for (const b of blocks) {
    b.name = b.days.length > 1 ? blockName(b.days.map((d) => d.name)) : b.days[0].name;
    b.subjects = [...new Set(b.days.flatMap((d) => d.subjects))];
    b.guessed = b.days.some((d) => !set.get(d.id) && !isCumulativePt(d.name));
  }
  return blocks;
}

/** The scores of an exam over its days (one entry each), taken together. */
export function blockScores(days: Exam[]): Partial<Record<SubjectCode, number>> {
  const out: Partial<Record<SubjectCode, number>> = {};
  for (const d of days) Object.assign(out, d.scores ?? {});
  return out;
}

/**
 * Scores for an exam over several days, written back to its days: each subject's score goes to the day
 * that has the subject, or to the first day when no day has it set. Empty scores are taken out.
 */
export function withScores(days: Exam[], scores: Partial<Record<SubjectCode, number>>): Exam[] {
  const out = days.map((d) => ({ ...d, scores: {} as Partial<Record<SubjectCode, number>> }));
  for (const [code, v] of Object.entries(scores) as [SubjectCode, number | undefined][]) {
    if (v == null || !Number.isFinite(v)) continue;
    const day = out.find((d) => d.subjects.includes(code)) ?? out[0];
    day.scores![code] = Math.max(0, Math.min(100, Math.round(v)));
  }
  return out.map((d) => {
    if (Object.keys(d.scores!).length) return d;
    const { scores: _drop, ...rest } = d;
    return rest;
  });
}

/** How long a weak exam result keeps its subject up in the plan, fading to a quarter of the boost. */
export const EXAM_BOOST_DAYS = 56;
/** The most extra weight a subject gets after a weak exam result. */
export const EXAM_BOOST_MAX = 0.5;

/**
 * Extra weight for a subject whose last exam score (entered on a past exam) was under the pass mark:
 * the further under, the more, up to 1 + EXAM_BOOST_MAX at 25 points under; it fades over EXAM_BOOST_DAYS
 * but keeps a quarter until a later exam with a passing score. 1 when there is no weak score.
 */
export function examBoost(state: PlannerState, code: SubjectCode, date: ISODate): { factor: number; exam: Exam; score: number } | null {
  const last = state.exams.filter((e) => e.endDate < date && e.scores?.[code] != null).sort((a, b) => (a.endDate < b.endDate ? 1 : -1))[0];
  if (!last) return null;
  const score = last.scores![code]!;
  if (score >= PASS_MARK) return null;
  const severity = Math.min(1, (PASS_MARK - score + 5) / 25);
  const fade = Math.max(0.25, 1 - daysBetween(last.endDate, date) / EXAM_BOOST_DAYS);
  return { factor: 1 + EXAM_BOOST_MAX * severity * fade, exam: last, score };
}
