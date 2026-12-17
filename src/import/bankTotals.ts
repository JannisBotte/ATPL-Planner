/**
 * Question counts a bank shows (FreeTAS counts every question it keeps), offered to take over as your
 * counts: what changed, checked for plausibility, and whether the count it replaces was typed by you.
 */
import { SUBJECT, subtopicById, topicById } from '../domain/syllabus';
import type { Bank, PlannerState, SubjectCode } from '../domain/types';

/** More questions than this for one subject, topic or subtopic is not a real count. */
export const MAX_COUNT = 5000;

export interface TotalChange {
  id: string;
  subject: SubjectCode;
  /** The count it replaces, if there is one. */
  from?: number;
  to: number;
  /** The count it replaces was typed by you: not taken over unless you tick it. */
  mine: boolean;
}

const subjectOf = (id: string): SubjectCode | undefined =>
  /^\d{3}$/.test(id) && SUBJECT[id as SubjectCode] ? (id as SubjectCode) : (subtopicById(id) ?? topicById(id))?.subject.code;

/** Counts of a bank's figures (topics and subtopics; a subject as the sum of the topics it shows) that differ from yours. */
export function bankTotalChanges(state: PlannerState, bank: Bank, rows: { id: string; subject: string; total: number }[]): TotalChange[] {
  const mine = state.settings.questionTotals?.[bank] ?? {};
  const from = state.settings.questionTotalsFrom?.[bank] ?? {};
  const declined = state.settings.questionTotalsDeclined?.[bank] ?? {};
  const counts = new Map<string, { subject: SubjectCode; to: number }>();
  const topicSum = new Map<SubjectCode, number>();
  for (const r of rows) {
    const subject = subjectOf(r.id);
    if (!subject || subject !== r.subject || /^\d{3}$/.test(r.id)) continue;
    if (!Number.isInteger(r.total) || r.total < 1 || r.total > MAX_COUNT) continue;
    counts.set(r.id, { subject, to: r.total });
    if (topicById(r.id) && !subtopicById(r.id)) topicSum.set(subject, (topicSum.get(subject) ?? 0) + r.total);
  }
  // a topic with no questions in the bank is missing from its figures: the subject is the sum of what it shows
  for (const [code, n] of topicSum) if (n <= MAX_COUNT) counts.set(code, { subject: code, to: n });
  const out: TotalChange[] = [];
  for (const [id, { subject, to }] of counts) {
    const was = mine[id];
    if (was === to || declined[id] === to) continue;
    out.push({ id, subject, from: was, to, mine: was != null && from[id] !== 'bank' });
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** Settings with the chosen counts taken over from the bank and marked as such; the others remembered as declined. */
export function takeTotals(state: PlannerState, bank: Bank, changes: TotalChange[], left: TotalChange[] = []): PlannerState['settings'] {
  const s = state.settings;
  if (!changes.length && !left.length) return s;
  const declined = { ...(s.questionTotalsDeclined?.[bank] ?? {}) };
  for (const c of left) declined[c.id] = c.to;
  for (const c of changes) delete declined[c.id];
  const totals = { ...(s.questionTotals?.[bank] ?? {}) };
  const marks = { ...(s.questionTotalsFrom?.[bank] ?? {}) };
  for (const c of changes) {
    totals[c.id] = c.to;
    marks[c.id] = 'bank';
  }
  return {
    ...s,
    questionTotals: { ...s.questionTotals, [bank]: totals },
    questionTotalsFrom: { ...s.questionTotalsFrom, [bank]: marks },
    questionTotalsDeclined: { ...s.questionTotalsDeclined, [bank]: declined },
  };
}
