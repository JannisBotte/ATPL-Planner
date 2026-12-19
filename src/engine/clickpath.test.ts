import { describe, expect, it } from 'vitest';
import { quickLine } from './clickpath';

describe('the set at a glance', () => {
  it('names subject, topics, what to pick and the questions', () => {
    expect(quickLine({ bank: 'atplq', subject: '050', topics: ['050-01', '050-06'], mode: 'review', questions: 80 })).toEqual([
      'MET',
      '050-01',
      '050-06',
      'Incorrect, then unseen',
      '80 Q',
    ]);
  });
  it('prefers subtopics and leaves topics out of mocks', () => {
    expect(
      quickLine({ bank: 'atplq', subject: '010', topics: ['010-06'], subtopics: ['010-06-04'], mode: 'unseen', questions: 40 }),
    ).toEqual(['LAW', '010-06-04', 'Unseen', '40 Q']);
    expect(quickLine({ bank: 'atplq', subject: '010', topics: [], mode: 'mock', questions: 44 })).toEqual(['LAW', 'Exam mode', '44 Q']);
    expect(quickLine({ bank: 'freetas', subject: '010', topics: [], mode: 'wrong', questions: 20 })).toEqual([
      'LAW',
      'all topics',
      'Only wrong',
      '20 Q',
    ]);
  });
});
