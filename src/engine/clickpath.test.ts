import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import { decodeSet, encodeSet } from '../shared/prepareCode';
import { LIGHT, bookmarkNames, countMarkTest, stepsFor, preparedSet, twoTests, quickLine, stepsAfter } from './clickpath';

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
      label: 'MET 050-01, 050-06 · test 2 of 3: every wrong answer',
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
      label: 'MET 050-01, 050-06 · test 3 of 3: 68 new questions',
    });
    // without the step: the whole set; a set of one test has no second part
    expect(preparedSet({ ...base, mode: 'afterLesson', questions: 30 }, st, 5, 2).questions).toBe(30);
    // test 1 had 5 questions, not the 25 estimated: test 2 gets the other 25
    const guess = ['Test 1 · Incorrectly answered, all of them (about 25)', 'Test 2 · Previously unseen questions, the rest (about 5)'];
    expect(preparedSet({ ...base, mode: 'review', questions: 30, steps: guess }, st, 5, 2).questions).toBe(5);
    expect(preparedSet({ ...base, mode: 'review', questions: 30, steps: guess }, st, 5, 2, 5).questions).toBe(25);
    expect(stepsAfter(guess, 30, 5)).toEqual([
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
    expect(stepsAfter([second], 30, 12)).toEqual(['Test 2 · My progress: Previously unseen questions, the rest (18)']);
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

describe('the bookmarks of a review', () => {
  const review = { bank: 'atplq', mode: 'review', subject: '061', topics: ['061-01'], questions: 40, minutes: 50, reason: '' } as const;
  const st = defaultState().settings;
  it('are test 1 of 3: half the set at most, only its categories, from every country', () => {
    const p = preparedSet({ ...review, topics: [...review.topics] }, st, 5, 0);
    expect(p).toMatchObject({ progress: 'Bookmarked questions', questions: 20, realExam: false, kind: 'study' });
    expect(p.bookmarks).toEqual(['Review later', 'Calculation', 'Chart']);
    expect(p).not.toHaveProperty('countries');
    expect(p.label).toMatch(/test 1 of 3: bookmarks/);
    expect(decodeSet(encodeSet(p))).toMatchObject({ bookmarks: p.bookmarks });
  });
  it('are left out without categories, in other sets and on the eve', () => {
    const off = { ...st, bookmarks: { later: false, calc: false, chart: false } as const };
    expect(bookmarkNames(review, off)).toBeNull();
    expect(preparedSet({ ...review, topics: [...review.topics] }, off, 5).label).toMatch(/test 1 of 2/);
    expect(bookmarkNames({ ...review, mode: 'unseen' }, st)).toBeNull();
    expect(bookmarkNames({ ...review, mode: 'wrong', reason: LIGHT }, st)).toBeNull();
  });
  it('count in the steps too', () => {
    expect(
      [
        'First · Saved Tests › Question Bookmarks: Review later, in this topic',
        'Test 1 · My progress: Incorrectly answered (done: 9)',
        'Test 2 · Only if Test 1 has fewer than 30: x',
      ].map(countMarkTest),
    ).toEqual([
      'Test 1 · Saved Tests › Question Bookmarks: Review later, in this topic',
      'Test 2 · My progress: Incorrectly answered (done, 9 questions so far)',
      'Test 3 · Only if Test 2 has fewer than 30: x',
    ]);
  });
});
