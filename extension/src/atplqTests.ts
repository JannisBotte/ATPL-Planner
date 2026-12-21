/**
 * ATPLQ tests from the data its web app loads: the report of a test (`/svc/api/test/getreportdetail`,
 * loaded when a test is finished or a report is opened) gives its start and end, the answers right and
 * wrong, and the same per topic; the dashboard (`/svc/api/user/getdashboarddata`) lists recent tests
 * with their date, size and score. Each becomes an attempt with the time it was taken.
 */
import { findSubject } from '../../src/import/lessonMatch';
import type { Attempt } from '../../src/shared/schema';
import type { SubjectCode } from '../../src/domain/types';
import { idFromCode } from './parse';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^\d+(\.\d+)?$/.test(v) ? +v : undefined;
const idOf = (v: unknown) => (typeof v === 'number' || (typeof v === 'string' && v.trim()) ? String(v) : undefined);

/** An ATPLQ date as an ISO timestamp; one without a zone is taken as local time, as the site shows it. */
export function isoOf(v: unknown): string | undefined {
  if (typeof v !== 'string' || !v.trim() || v.startsWith('0001-')) return undefined;
  const t = Date.parse(v);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

interface Part {
  subject: SubjectCode;
  n: number;
  right: number;
  topics: Set<string>;
  subs: Set<string>;
  /** Questions left unanswered. */
  empty: number;
  /** Answers per topic or subtopic, as the report's chart gives them. */
  byId: Map<string, { questions: number; correct: number }>;
}

function fromReport(r: Obj): Attempt[] {
  const test = r.test;
  if (!isObj(test) || test.finish === false || r.isResultsHidden === true) return [];
  const id = idOf(test.id);
  const at = isoOf(test.endDate) ?? isoOf(test.startDate);
  if (!id || !at) return [];
  const kind: Attempt['kind'] = test.isExam === true ? 'exam' : 'practice';
  const name = typeof test.name === 'string' && test.name.trim() ? test.name.trim().slice(0, 80) : undefined;
  const seconds = num(test.testTimeSecondCount) ?? 0;

  // per topic from the chart: one part per subject
  const parts = new Map<SubjectCode, Part>();
  for (const c of Array.isArray(r.chart) ? r.chart : []) {
    if (!isObj(c)) continue;
    const ref = idFromCode(String(c.lessonName ?? c.x ?? ''));
    if (!ref) continue;
    const right = num(c.correctSum) ?? 0;
    const n = right + (num(c.wrongSum) ?? 0);
    if (n <= 0) continue;
    const p = parts.get(ref.subject) ?? {
      subject: ref.subject,
      n: 0,
      right: 0,
      topics: new Set<string>(),
      subs: new Set<string>(),
      empty: 0,
      byId: new Map<string, { questions: number; correct: number }>(),
    };
    p.empty += num(c.unansweredSum) ?? 0;
    const one = p.byId.get(ref.id) ?? { questions: 0, correct: 0 };
    p.byId.set(ref.id, { questions: one.questions + n, correct: one.correct + right });
    p.n += n;
    p.right += right;
    const bits = ref.id.split('-');
    p.topics.add(bits.slice(0, 2).join('-'));
    if (bits.length === 3) p.subs.add(ref.id);
    parts.set(ref.subject, p);
  }
  if (!parts.size) {
    const right = num(test.trueAnswerCount) ?? 0;
    const n = right + (num(test.falseAnswerCount) ?? 0);
    const subject = idFromCode(name ?? '')?.subject ?? (name ? findSubject(name) : undefined);
    if (!subject || n <= 0) return [];
    parts.set(subject, { subject, n, right, topics: new Set(), subs: new Set(), empty: 0, byId: new Map() });
  }
  const total = [...parts.values()].reduce((a, p) => a + p.n, 0);
  // questions not answered: named by the report, or the test's size beyond the answers
  const size = num(test.questionCount) ?? num(test.totalQuestionCount);
  const empty =
    num(test.emptyAnswerCount) ??
    num(test.unansweredCount) ??
    num(test.blankAnswerCount) ??
    (size != null && size > total ? size - total : 0);
  return [...parts.values()].map((p) => ({
    id: parts.size > 1 ? `${id}:${p.subject}` : id,
    at,
    subject: p.subject,
    questions: p.n,
    correct: p.right,
    topics: p.topics.size ? [...p.topics].sort() : undefined,
    subtopics: p.subs.size ? [...p.subs].sort() : undefined,
    parts: p.byId.size ? [...p.byId].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, x]) => ({ id, ...x })) : undefined,
    skipped: p.empty > 0 ? Math.round(p.empty) : parts.size === 1 && empty > 0 ? Math.round(empty) : undefined,
    kind,
    name,
    minutes: seconds > 0 ? Math.max(1, Math.round(((seconds / 60) * p.n) / total)) : undefined,
  }));
}

/** A dashboard entry: date, size and score only. Marked partial, so a report of the same test wins. */
function fromListItem(x: unknown): Attempt | null {
  if (!isObj(x)) return null;
  const id = idOf(x.testId);
  const at = isoOf(x.createDate);
  const n = num(x.questionCount);
  const pct = num(x.y);
  const label = typeof x.lessonName === 'string' ? x.lessonName : '';
  const ref = idFromCode(label);
  const subject = ref?.subject ?? findSubject(label);
  if (!id || !at || !n || pct == null || pct > 100 || !subject) return null;
  const bits = ref?.id.split('-') ?? [];
  return {
    id,
    at,
    subject,
    questions: n,
    correct: Math.round((pct / 100) * n),
    topics: bits.length >= 2 ? [bits.slice(0, 2).join('-')] : undefined,
    subtopics: bits.length === 3 ? [ref!.id] : undefined,
    kind: x.isExam === true ? 'exam' : 'practice',
    partial: true,
  };
}

/** Attempts in one piece of data the site loaded; empty when it holds none. */
export function attemptsFromAtplq(data: unknown): Attempt[] {
  if (!isObj(data)) return [];
  if (isObj(data.test)) return fromReport(data);
  const report = isObj(data.report) ? data.report : null;
  if (report) {
    const list = [...(Array.isArray(report.studyList) ? report.studyList : []), ...(Array.isArray(report.examList) ? report.examList : [])];
    return list.map(fromListItem).filter((a): a is Attempt => !!a);
  }
  return [];
}
