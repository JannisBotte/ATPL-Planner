import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { ResultLog } from '../domain/types';
import { SUBJECT } from '../domain/syllabus';
import type { PlannerState } from '../domain/types';
import { buildModel, subjectTotalOf, topicTotalOf } from './model';

const withCounts = (counts: Record<string, number>): PlannerState => {
  const s = defaultState();
  return { ...s, settings: { ...s.settings, questionTotals: { atplq: counts } } };
};
const topics = SUBJECT['050'].topics.map((t) => t.id);

describe('question counts', () => {
  it('takes the topics’ sum for the subject once every topic is known, also over a subject count that differs', () => {
    const counts = Object.fromEntries(topics.map((id) => [id, 10]));
    expect(subjectTotalOf(withCounts(counts), '050', 'atplq')).toEqual({ v: topics.length * 10, source: 'parts' });
    expect(subjectTotalOf(withCounts({ ...counts, '050': 7 }), '050', 'atplq')).toEqual({ v: topics.length * 10, source: 'parts' });
  });

  it('never leaves a topic with one question when the topics add up to more than the subject', () => {
    const s = withCounts({ '050': 100, [topics[0]]: 150 });
    expect(topicTotalOf(s, topics[1], 'atplq').v).toBeGreaterThan(1);
    expect(subjectTotalOf(s, '050', 'atplq').v).toBe(150 + topics.slice(1).reduce((a, id) => a + topicTotalOf(s, id, 'atplq').v, 0));
  });

  it('works out the subject from the topics without a subject count', () => {
    const s = withCounts({ [topics[0]]: 80 });
    expect(subjectTotalOf(s, '050', 'atplq').v).toBe(80 + topics.slice(1).reduce((a, id) => a + topicTotalOf(s, id, 'atplq').v, 0));
  });

  it('shares the rest of a subject count among the topics not entered, by weight', () => {
    const s = withCounts({ '050': 3000, [topics[0]]: 100 });
    expect(subjectTotalOf(s, '050', 'atplq').v).toBe(3000);
    const rest = topics.slice(1).reduce((a, id) => a + topicTotalOf(s, id, 'atplq').v, 0);
    expect(Math.abs(rest - 2900)).toBeLessThanOrEqual(topics.length);
  });
});

describe('answers per topic and subtopic', () => {
  it('scores and covers each topic and subtopic by what the bank reported, not evenly', () => {
    const s = defaultState();
    const log = {
      id: 'l1',
      date: '2027-01-05',
      bank: 'atplq' as const,
      subject: '050' as const,
      topics: ['050-01', '050-02'],
      mode: 'unseen' as const,
      questions: 20,
      pct: 70,
      source: 'extension' as const,
      parts: [
        { id: '050-01-02', questions: 16, correct: 16 },
        { id: '050-02', questions: 4, correct: 0 },
      ],
    };
    const m = buildModel({ ...s, logs: [log] }, null).topics;
    expect(m['050-01'].practices).toEqual([{ date: '2027-01-05', pct: 100, questions: 16 }]);
    expect(m['050-02'].practices).toEqual([{ date: '2027-01-05', pct: 0, questions: 4 }]);
    // the answers of 050-01 went to its subtopic 02 only
    expect(Object.keys(m['050-01'].subSeen)).toEqual(['050-01-02']);
    // without parts the same result is spread evenly, at one score
    const even = buildModel({ ...s, logs: [{ ...log, parts: undefined }] }, null).topics;
    expect(even['050-01'].practices[0]).toMatchObject({ pct: 70, questions: 10 });
  });
});

describe('open wrong answers', () => {
  const set = (over: Partial<ResultLog>): ResultLog => ({
    id: over.date + String(over.mode),
    date: '2027-01-04',
    bank: 'atplq',
    subject: '050',
    topics: ['050-01'],
    mode: 'unseen',
    questions: 40,
    pct: 70,
    source: 'extension',
    ...over,
  });
  const open = (...logs: ResultLog[]) => buildModel({ ...defaultState(), logs }, null).topics['050-01'].wrongOpen;

  it('closes them with a review: it goes over the open ones first, then takes new questions', () => {
    expect(open(set({}))).toBe(12);
    // 12 open ones redone, 80 % right: 2.4 stay; 8 new ones, 1.6 of them wrong
    expect(open(set({}), set({ date: '2027-01-06', mode: 'review', questions: 20, pct: 80 }))).toBe(4);
    // a short one only gets to some of them
    expect(open(set({}), set({ date: '2027-01-06', mode: 'review', questions: 5, pct: 80 }))).toBe(8);
  });

  it('closes them with a set of wrong answers, in the bank it was in', () => {
    expect(open(set({}), set({ date: '2027-01-06', mode: 'wrong', questions: 10, pct: 90 }))).toBe(3);
    expect(open(set({}), set({ date: '2027-01-06', mode: 'wrong', questions: 10, pct: 90, bank: 'freetas' }))).toBe(12);
  });
});
