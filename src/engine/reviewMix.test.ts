import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { PlannerState, ResultLog, Task } from '../domain/types';
import { decodeSet, encodeSet } from '../shared/prepareCode';
import { LIGHT, bookmarkNames, preparedSet, quickLine, stepsAfter, testParts } from './clickpath';
import { buildModel } from './model';
import { mixWhy, withMix } from './reviewMix';
import { setDone, testsFor } from './setDone';

const DAY = '2027-01-12';
const auto = { ...defaultState().settings, autoBookmark: true };
const task = (x: Partial<Task> = {}): Task => ({
  id: 't1',
  bank: 'atplq',
  subject: '061',
  mode: 'review',
  topics: ['061-01'],
  questions: 30,
  minutes: 40,
  reason: '',
  steps: [],
  ...x,
});
const parts = (mix: Task['mix'], x: Partial<Task> = {}) => testParts(task({ mix, ...x })).map((p) => `${p.part}:${p.n}`).join(' '); // prettier-ignore

describe('the tests of a review', () => {
  it('share the set by what is there, and leave out what is not worth a test', () => {
    expect(parts({ due: 12, wrong: 6, left: 90 })).toBe('0:12 1:6 2:12');
    // what is due never takes more than half, also when much more waits
    expect(parts({ due: 80, wrong: 4, left: 90 })).toBe('0:15 1:4 2:11');
    // many wrong answers: both, by their numbers, nothing new
    expect(parts({ due: 10, wrong: 40, left: 90 })).toBe('0:6 1:24');
    expect(parts({ due: 4, wrong: 12, left: 90 })).toBe('1:12 2:18');
    expect(parts({ due: 0, wrong: 2, left: 90 })).toBe('2:30');
    expect(parts({ due: 0, wrong: 0, left: 0 })).toBe('3:30');
    expect(parts({ due: 8, wrong: 0, left: 2 })).toBe('0:8 3:22');
    // nor are new ones asked for when they fill less than half of their test
    expect(parts({ due: 0, wrong: 0, left: 9 })).toBe('3:30');
    // a rest under five is no test of its own
    expect(parts({ due: 0, wrong: 27, left: 90 })).toBe('1:30');
    // too small a set to split
    expect(parts({ due: 9, wrong: 0, left: 9 }, { questions: 8 })).toBe('2:8');
  });
  it('always add up to the set, with at least one that makes it done', () => {
    for (let q = 5; q <= 80; q += 5)
      for (const due of [0, 3, 5, 9, 30, 90])
        for (const wrong of [0, 2, 3, 11, 60])
          for (const left of [0, 4, 50]) {
            for (const mode of ['review', 'afterLesson', 'wrong'] as const) {
              const t = task({ mix: { due, wrong, left }, questions: q, mode });
              const p = testParts(t);
              expect(p.reduce((a, x) => a + x.n, 0)).toBe(q);
              expect(p.every((x) => x.n >= Math.min(3, q))).toBe(true);
              expect(testsFor(t)).toBe(p.filter((x) => x.part).length);
              expect(testsFor(t)).toBeGreaterThan(0);
            }
          }
  });
  it('offer bookmarks set by hand every time, as nobody counts them', () => {
    expect(parts({ due: null, wrong: 8, left: 90 })).toBe('0:15 1:8 2:22');
  });
  it('are done with the tests planned', () => {
    const log = (questions: number, x: Partial<ResultLog> = {}) => ({ id: `${questions}`, date: DAY, bank: 'atplq', subject: '061', topics: [], mode: 'review', questions, source: 'extension', ...x }) as ResultLog; // prettier-ignore
    const t = task({ mix: { due: 12, wrong: 6, left: 90 } });
    expect(setDone(t, [log(9, { marked: true }), log(4)])).toBe(false);
    expect(setDone(t, [log(9, { marked: true }), log(4), log(10)])).toBe(true);
    expect(setDone(task({ mix: { due: 0, wrong: 0, left: 90 } }), [log(28)])).toBe(true);
  });
});

describe('what ATPLQ is asked for', () => {
  const t = task({ mix: { due: 12, wrong: 6, left: 90 } });
  it('each test in turn, the last with what is left', () => {
    const p = preparedSet(t, auto, 5);
    expect(p).toMatchObject({ progress: 'Bookmarked questions', bookmarks: ['Review later'], questions: 12, realExam: false });
    expect(p).not.toHaveProperty('countries');
    expect(p.label).toMatch(/test 1 of 3: bookmarks/);
    expect(decodeSet(encodeSet(p))).toMatchObject({ bookmarks: ['Review later'] });
    expect(preparedSet(t, auto, 5, 1)).toMatchObject({ progress: 'Incorrectly answered', questions: 0 });
    expect(preparedSet(t, auto, 5, 2, 15)).toMatchObject({ progress: 'Previously unseen', questions: 15 });
  });
  it('no more wrong answers than the set has room for', () => {
    expect(preparedSet(task({ mix: { due: 0, wrong: 70, left: 90 } }), auto, 5).questions).toBe(30);
  });
  it('one test where one is enough, and the bookmarks still when you ask for them', () => {
    const one = task({ mix: { due: 0, wrong: 0, left: 90 } });
    expect(preparedSet(one, auto, 5)).toMatchObject({ progress: 'Previously unseen', questions: 30 });
    expect(preparedSet(one, auto, 5).label).not.toMatch(/test/);
    expect(preparedSet(one, auto, 5, 0)).toMatchObject({ progress: 'Bookmarked questions', questions: 15 });
    expect(preparedSet(task({ mix: { due: 0, wrong: 0, left: 0 } }), auto, 5)).toMatchObject({ progress: '', questions: 30 });
  });
  it('the categories of the subject when you mark by hand, none on the eve', () => {
    const st = defaultState().settings;
    expect(bookmarkNames(t, st)).toEqual(['Review later', 'Calculation', 'Chart']);
    expect(bookmarkNames({ ...t, mode: 'wrong', reason: LIGHT }, st)).toBeNull();
    expect(bookmarkNames({ ...t, mode: 'unseen' }, st)).toBeNull();
  });
});

describe('the mix of a day', () => {
  const log = (date: string, x: Partial<ResultLog> = {}): ResultLog => ({ id: date + (x.id ?? ''), date, bank: 'atplq', subject: '061', topics: ['061-01'], mode: 'unseen', questions: 40, pct: 70, source: 'extension', ...x }); // prettier-ignore
  const state = (x: Partial<PlannerState> = {}): PlannerState => ({ ...defaultState(), settings: auto, logs: [log('2027-01-05')], ...x });
  const open = (again: string) => ({ '061-01': { n: 9, again, last: '2027-01-05' } });
  const t = task();

  it('takes what is due, not what was right only yesterday', () => {
    expect(withMix(t, state({ openQuestions: open('2027-01-12') }), DAY).mix).toMatchObject({ due: 9, wrong: 12 });
    expect(withMix(t, state({ openQuestions: open('2027-01-14') }), DAY).mix).toMatchObject({ due: 0 });
  });
  it('takes all of it shortly before the exam', () => {
    const s = state({ openQuestions: open('2027-01-19'), exams: [{ id: 'e', kind: 'lba', name: 'LBA', date: '2027-01-18', endDate: '2027-01-18', prepDays: 0, subjects: ['061'] }] }); // prettier-ignore
    expect(withMix(t, s, DAY).mix!.due).toBe(9);
  });
  it('trusts the number ATPLQ gives, unless you practised since', () => {
    const at = (updatedAt: string) => state({ bankStats: { atplq: { '061-01': { total: 400, seen: 40, wrongOpen: 1, updatedAt } }, freetas: {} } }); // prettier-ignore
    expect(withMix(t, at('2027-01-06T10:00:00Z'), DAY).mix!.wrong).toBe(1);
    expect(withMix(t, at('2027-01-04T10:00:00Z'), DAY).mix!.wrong).toBe(12);
  });
  it('writes the steps and the reason to match', () => {
    const w = withMix(t, state({ openQuestions: open('2027-01-12') }), DAY);
    expect(w.steps.filter((x) => /^Test/.test(x))).toEqual([
      'Test 1 · Bookmarked questions: only Review later, if there are any (about 9)',
      'Test 2 · My progress: Incorrectly answered (about 12)',
      'Test 3 · My progress: Previously unseen questions (9)',
    ]);
    expect(stepsAfter(w, w.steps, 17).at(-1)).toBe('Test 3 · My progress: Previously unseen questions (13)');
    expect(quickLine(w)).toContain('Bookmarks, then incorrect, then unseen');
    expect(mixWhy(w, testParts(w))).toBe(
      '9 questions you had right only once are due again; about 12 wrong answers are open; new questions fill it up',
    );
  });
  it('leaves other sets and FreeTAS alone', () => {
    for (const x of [{ mode: 'unseen' }, { mode: 'mock' }, { bank: 'freetas' }, { mode: 'wrong', reason: LIGHT }] as Partial<Task>[])
      expect(withMix(task(x), state(), DAY)).not.toHaveProperty('mix');
  });
  it('bookmarks answered do not count as new questions nor close wrong answers', () => {
    const m = (x: Partial<ResultLog>) => buildModel(state({ logs: [log('2027-01-05'), log('2027-01-06', { mode: 'review', questions: 20, pct: 100, ...x })] }), DAY).topics['061-01']; // prettier-ignore
    const plain = buildModel(state(), DAY).topics['061-01'];
    expect(m({ marked: true })).toMatchObject({ seen: plain.seen, wrongOpen: plain.wrongOpen });
    expect(m({ marked: true, pct: 50 }).wrongOpen).toBe(plain.wrongOpen + 10);
  });
});
