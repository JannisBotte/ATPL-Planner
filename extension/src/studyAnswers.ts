/**
 * Subtopics of an ATPLQ test from the data the site loads for itself, so they do not depend on the "Study analytics"
 * panel being open at the right moment:
 *
 * - `getuserdata` holds the subject tree: each lesson's id with its EASA code ("022-12-09 - …");
 * - `gettestdetail` (when a test opens) and `getquestion` (each question) give a question's subtopic
 *   (`thirdSubLessonId`) and topic (`subLessonId`);
 * - `saveAnswer` says whether the answer just given was right (for the question last loaded);
 * - `getreportdetail` (the report after the test) says it for every question.
 *
 * Only ids and right or wrong are kept: no question text, no names. Pure: the glue is in studyWatch.ts.
 */
import { isoOf } from './atplqTests';
import { idFromCode } from './parse';
import type { StudyBreakdown } from './studyAnalytics';

/** Where a question belongs: ATPLQ's lesson ids of its subtopic and topic. */
export interface QuestionPlace {
  third?: number;
  sub?: number;
}

/** What is known of one test's questions. */
export interface TestAnswers {
  /** The test's id (as in /study/<id>). */
  id: string;
  /** Last change (ISO). */
  at: string;
  /** Question id → where it belongs. */
  q: Record<string, QuestionPlace>;
  /** Question id → answered right. */
  answers: Record<string, boolean>;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);
const key = (v: unknown) => (typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v)) ? String(v) : null);

/** Lesson id → EASA topic or subtopic id, from the subject tree of `getuserdata`. */
export function lessonCodes(data: unknown): Record<string, string> | null {
  if (!isObj(data) || !Array.isArray(data.lessons)) return null;
  const out: Record<string, string> = {};
  const walk = (list: unknown[]) => {
    for (const l of list) {
      if (!isObj(l)) continue;
      const id = key(l.id);
      const ref = idFromCode(String(l.shortName ?? l.name ?? ''));
      if (id && ref) out[id] = ref.id;
      if (Array.isArray(l.children)) walk(l.children);
    }
  };
  walk(data.lessons);
  return Object.keys(out).length ? out : null;
}

const placeOf = (q: Record<string, unknown>): QuestionPlace => ({ third: num(q.thirdSubLessonId), sub: num(q.subLessonId) });

/** A test's questions and where they belong, from `gettestdetail`; whether it is an exam, which have a bookmark and which an answer. */
export function testQuestions(
  data: unknown,
): { testId: string; q: Record<string, QuestionPlace>; exam: boolean | null; saved: string[]; answered: string[] } | null {
  if (!isObj(data) || !isObj(data.userTest) || !Array.isArray(data.questionList)) return null;
  const testId = key(data.userTest.id);
  if (!testId) return null;
  const q: Record<string, QuestionPlace> = {};
  const saved: string[] = [];
  const answered: string[] = [];
  for (const x of data.questionList) {
    if (!isObj(x) || !key(x.id)) continue;
    q[key(x.id)!] = placeOf(x);
    if (Array.isArray(x.bookmarkCategoryIds) && x.bookmarkCategoryIds.length) saved.push(key(x.id)!);
    if (x.answer != null) answered.push(key(x.id)!);
  }
  const { isExam, isSecureExam } = data.userTest;
  return { testId, q, exam: isExam === true || isSecureExam === true ? true : isExam === false ? false : null, saved, answered };
}

/** The question just loaded, from `getquestion`. */
export function loadedQuestion(data: unknown): { qid: string; place: QuestionPlace } | null {
  if (!isObj(data) || !isObj(data.question) || !key(data.question.id)) return null;
  return { qid: key(data.question.id)!, place: placeOf(data.question) };
}

const rightOf = (x: Record<string, unknown>): boolean | null => {
  const pick = typeof x.selectOption === 'string' ? x.selectOption.trim() : '';
  const right = typeof x.trueOption === 'string' ? x.trueOption.trim() : '';
  if (pick && right) return pick === right;
  return typeof x.answer === 'boolean' && (pick || x.hasAnswered === true) ? x.answer : null;
};

/** Whether the answer just saved was right, from `saveAnswer`; null when it does not say. */
export function savedAnswer(data: unknown): boolean | null {
  if (!isObj(data) || !('trueOption' in data || 'answer' in data) || data.success === false) return null;
  return rightOf(data);
}

/** Every answered question of a finished test, right or wrong, from `getreportdetail`. */
export function reportAnswers(
  data: unknown,
): { testId: string; answers: Record<string, boolean>; q: Record<string, QuestionPlace>; at?: string } | null {
  if (!isObj(data) || !isObj(data.test) || !Array.isArray(data.questionList)) return null;
  const testId = key(data.test.id);
  if (!testId) return null;
  const answers: Record<string, boolean> = {};
  const q: Record<string, QuestionPlace> = {};
  for (const x of data.questionList) {
    if (!isObj(x) || !key(x.id)) continue;
    const r = rightOf(x);
    if (r != null) answers[key(x.id)!] = r;
    const p = placeOf(x);
    if (p.third || p.sub) q[key(x.id)!] = p;
  }
  return { testId, answers, q, at: isoOf(data.test.endDate) ?? isoOf(data.test.startDate) };
}

/** Two reads of the same test together: the later one wins per question, places fill in. */
export function mergeAnswers(old: TestAnswers | undefined, add: Partial<TestAnswers> & { id: string; at: string }): TestAnswers {
  const q = { ...(old?.q ?? {}) };
  for (const [id, p] of Object.entries(add.q ?? {})) q[id] = { third: p.third ?? q[id]?.third, sub: p.sub ?? q[id]?.sub };
  return { id: add.id, at: add.at, q, answers: { ...(old?.answers ?? {}), ...(add.answers ?? {}) } };
}

/**
 * The test's answers per topic and subtopic, in the panel's form (a topic row holds all of its answers). Null when a
 * question's place is unknown, so a partial count never passes for the test.
 */
export function breakdownOf(t: TestAnswers, codes: Record<string, string>): StudyBreakdown | null {
  const rows = new Map<string, { id: string; correct: number; wrong: number; left: number }>();
  const add = (id: string, right: boolean) => {
    const r = rows.get(id) ?? { id, correct: 0, wrong: 0, left: 0 };
    if (right) r.correct++;
    else r.wrong++;
    rows.set(id, r);
  };
  const entries = Object.entries(t.answers);
  if (!entries.length) return null;
  for (const [qid, right] of entries) {
    const p = t.q[qid];
    const sub = p?.third ? codes[String(p.third)] : undefined;
    const topic = (p?.sub ? codes[String(p.sub)] : undefined) ?? sub?.split('-').slice(0, 2).join('-');
    if (!topic) return null;
    add(topic, right);
    if (sub && sub.startsWith(topic + '-')) add(sub, right);
  }
  const all = [...rows.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  return { id: t.id, at: t.at, subject: all[0].id.slice(0, 3), rows: all, source: 'answers' };
}
