/**
 * Question counts a bank shows (FreeTAS counts every question it keeps), offered to take over as your
 * counts: what changed, checked for plausibility, and whether the count it replaces was typed by you.
 */
import { today } from '../domain/dates';
import { SUBJECT, subtopicById, topicById } from '../domain/syllabus';
import type { Bank, ISODate, PlannerState, SubjectCode } from '../domain/types';
import { progressTests } from '../engine/phases';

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

/** A count row from the bank: all its questions, and per progress test when it shows them. */
export interface BankCount {
  id: string;
  subject: string;
  total: number;
  pts?: Record<string, number>;
}

/** 'PT 5', 'Progress test 5' → 'PT5'. */
const ptKey = (name: string) => {
  const m = /(?:pt|progress\s*test)\s*(\d)/i.exec(name);
  return m ? `PT${m[1]}` : undefined;
};

/**
 * The progress test whose block a subject is in on a date: the next PT with that subject, or the last
 * one when none is ahead. Its pool is what the bank's filter shows for that PT.
 */
export function ptOf(state: PlannerState, subject: SubjectCode, date: ISODate): string | undefined {
  const pts = progressTests(state).filter((e) => e.subjects.includes(subject));
  const pt = pts.find((e) => e.endDate >= date) ?? pts[pts.length - 1];
  return pt ? ptKey(pt.name) : undefined;
}

/** The count for a row: the questions of the current PT block when the bank counts per PT, else all of them. */
const countOf = (state: PlannerState, r: BankCount, subject: SubjectCode, date: ISODate) => {
  const pt = r.pts ? ptOf(state, subject, date) : undefined;
  return pt && r.pts?.[pt] ? r.pts[pt] : r.total;
};

const subjectOf = (id: string): SubjectCode | undefined =>
  /^\d{3}$/.test(id) && SUBJECT[id as SubjectCode] ? (id as SubjectCode) : (subtopicById(id) ?? topicById(id))?.subject.code;

/** Counts of a bank's figures (topics and subtopics; a subject as the sum of the topics it shows) that differ from yours. */
export function bankTotalChanges(state: PlannerState, bank: Bank, rows: BankCount[], date: ISODate = today()): TotalChange[] {
  const mine = state.settings.questionTotals?.[bank] ?? {};
  const from = state.settings.questionTotalsFrom?.[bank] ?? {};
  const declined = state.settings.questionTotalsDeclined?.[bank] ?? {};
  const counts = new Map<string, { subject: SubjectCode; to: number }>();
  const topicSum = new Map<SubjectCode, number>();
  for (const r of rows) {
    const subject = subjectOf(r.id);
    if (!subject || subject !== r.subject || /^\d{3}$/.test(r.id)) continue;
    const to = countOf(state, r, subject, date);
    if (!Number.isInteger(to) || to < 1 || to > MAX_COUNT) continue;
    counts.set(r.id, { subject, to });
    if (topicById(r.id) && !subtopicById(r.id)) topicSum.set(subject, (topicSum.get(subject) ?? 0) + to);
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

/**
 * Counts typed from the bank's topic filter for one subject: each topic's count (empty removes it), marked as
 * typed by you, and the subject as the sum of every topic count it now has, like the counts read from the bank.
 */
export function typedTopicTotals(
  state: PlannerState,
  bank: Bank,
  subject: SubjectCode,
  counts: Record<string, number | undefined>,
): PlannerState['settings'] {
  const s = state.settings;
  const totals = { ...(s.questionTotals?.[bank] ?? {}) };
  const marks = { ...(s.questionTotalsFrom?.[bank] ?? {}) };
  for (const [id, v] of Object.entries(counts)) {
    if (topicById(id)?.subject.code !== subject || subtopicById(id)) continue;
    if (v != null && Number.isInteger(v) && v >= 1 && v <= MAX_COUNT) totals[id] = v;
    else delete totals[id];
    delete marks[id];
  }
  const sum = SUBJECT[subject].topics.reduce((a, t) => a + (totals[t.id] ?? 0), 0);
  if (sum > 0) totals[subject] = sum;
  else delete totals[subject];
  delete marks[subject];
  return {
    ...s,
    questionTotals: { ...s.questionTotals, [bank]: totals },
    questionTotalsFrom: { ...s.questionTotalsFrom, [bank]: marks },
  };
}
