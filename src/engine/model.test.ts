import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import { SUBJECT } from '../domain/syllabus';
import type { PlannerState } from '../domain/types';
import { subjectTotalOf, topicTotalOf } from './model';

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
