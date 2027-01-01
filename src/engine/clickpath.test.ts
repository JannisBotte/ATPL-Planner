import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import { stepsFor, preparedSet, twoTests, quickLine, stepsAfter } from './clickpath';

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

describe('a set for the extension to prepare', () => {
  const st = { ...defaultState().settings, atplqFilter: 'Only real exam questions' };
  const base = { bank: 'atplq' as const, subject: '050' as const, topics: ['050-01', '050-06'], minutes: 60, reason: '' };
  it('asks for every wrong answer first in a review', () => {
    expect(preparedSet({ ...base, mode: 'review', questions: 80 }, st, 5)).toEqual({
      bank: 'atplq',
      subject: '050',
      topics: ['050-01', '050-06'],
      questions: 0,
      progress: 'Incorrectly answered',
      realExam: true,
      countries: ['Germany (LBA)'],
      kind: 'study',
      label: 'MET 050-01, 050-06 · test 1 of 2: every wrong answer',
      at: 5,
    });
  });
  it('then new questions for the rest of a review, as many as its step says', () => {
    const steps = [
      'Open ATPLQ',
      'Test 1 · My progress: Incorrectly answered, all of them (about 12)',
      'Test 2 · My progress: Previously unseen questions, the rest (about 68)',
    ];
    expect(preparedSet({ ...base, mode: 'review', questions: 80, steps }, st, 5, 2)).toMatchObject({
      questions: 68,
      progress: 'Previously unseen',
      label: 'MET 050-01, 050-06 · test 2 of 2: 68 new questions',
    });
    // without the step: the whole set; a set of one test has no second part
    expect(preparedSet({ ...base, mode: 'afterLesson', questions: 30 }, st, 5, 2).questions).toBe(30);
    // test 1 had 5 questions, not the 25 estimated: test 2 gets the other 25
    const guess = ['Test 1 · Incorrectly answered, all of them (about 25)', 'Test 2 · Previously unseen questions, the rest (about 5)'];
    expect(preparedSet({ ...base, mode: 'review', questions: 30, steps: guess }, st, 5, 2).questions).toBe(5);
    expect(preparedSet({ ...base, mode: 'review', questions: 30, steps: guess }, st, 5, 2, 5).questions).toBe(25);
    expect(stepsAfter({ bank: 'atplq', mode: 'review', questions: 30, steps: guess }, guess, 5)).toEqual([
      'Test 1 · Incorrectly answered, all of them (done: 5)',
      'Test 2 · Previously unseen questions, the rest (25)',
    ]);
    expect(preparedSet({ ...base, mode: 'unseen', questions: 50 }, st, 5, 2)).toMatchObject({
      questions: 50,
      label: 'MET 050-01, 050-06 · 50 questions',
    });
    expect(twoTests({ bank: 'atplq', mode: 'review' })).toBe(true);
    expect(twoTests({ bank: 'freetas', mode: 'review' })).toBe(false);
  });
  it('says when a review needs its second test only if there are fewer wrong answers than expected', () => {
    const steps = stepsFor({ ...base, mode: 'review', questions: 30 }, st, 40);
    const second = 'Test 2 · Only if Test 1 has fewer than 30: my progress: Previously unseen questions, the rest';
    expect(steps).toContain(second);
    expect(steps.join()).not.toContain('about 0');
    expect(preparedSet({ ...base, mode: 'review', questions: 30, steps }, st, 5, 2, 12).questions).toBe(18);
    expect(stepsAfter({ bank: 'atplq', mode: 'review', questions: 30, steps: [second] }, [second], 12)).toEqual([
      'Test 2 · My progress: Previously unseen questions, the rest (18)',
    ]);
  });
  it('names every country chosen in Settings, and none when there is none', () => {
    const two = { ...st, atplqCountries: ['Germany (LBA)', 'Austria (Austro Control)'] };
    expect(preparedSet({ ...base, mode: 'unseen', questions: 50 }, two, 0).countries).toEqual([
      'Germany (LBA)',
      'Austria (Austro Control)',
    ]);
    expect(preparedSet({ ...base, mode: 'unseen', questions: 50 }, { ...st, atplqCountry: '', atplqCountries: [] }, 0)).not.toHaveProperty(
      'countries',
    );
  });
  it('counts new questions, and takes a mock as a whole exam', () => {
    expect(preparedSet({ ...base, mode: 'unseen', questions: 50, subtopics: ['050-01-02'] }, st, 0)).toMatchObject({
      subtopics: ['050-01-02'],
      questions: 50,
      progress: 'Previously unseen',
      label: 'MET 050-01-02 · 50 questions',
    });
    expect(preparedSet({ ...base, mode: 'mock', questions: 84 }, { ...st, atplqFilter: '' }, 0)).toMatchObject({
      topics: [],
      questions: 0,
      kind: 'exam',
      realExam: false,
      progress: '',
    });
  });
});
