import { describe, expect, it } from 'vitest';
import type { ResultLog, Task } from '../domain/types';
import { doneIds, doneOn, setDone } from './setDone';

const task = (mode: Task['mode'], questions = 80, bank: Task['bank'] = 'atplq') => ({ id: 't1', bank, mode, questions });
const log = (questions: number, extra: Partial<ResultLog> = {}): ResultLog => ({
  id: `l${questions}${extra.skipped ?? ''}`,
  date: '2027-01-05',
  bank: 'atplq',
  subject: '050',
  topics: ['050-01'],
  mode: 'review',
  questions,
  taskId: 't1',
  source: 'extension',
  ...extra,
});

describe('when a set is done', () => {
  it('is not done without a result', () => {
    expect(setDone(task('unseen'), [])).toBe(false);
  });

  it('the bookmarks before a review count with their questions, not as one of its two tests', () => {
    const marks = log(12, { marked: true });
    expect(setDone(task('review'), [marks, log(11)])).toBe(false);
    expect(setDone(task('review'), [marks, log(11), log(30)])).toBe(true);
    expect(setDone(task('wrong'), [marks])).toBe(false);
    expect(setDone(task('review'), [marks, log(68)])).toBe(true);
  });

  it('a review done as two ATPLQ tests needs both: test 1 alone only starts it', () => {
    expect(setDone(task('review'), [log(11)])).toBe(false);
    expect(setDone(task('review'), [log(11), log(30)])).toBe(true);
    // all its questions in one test are enough
    expect(setDone(task('review'), [log(80)])).toBe(true);
  });

  it('a test stopped early does not finish the set; one with nothing left does', () => {
    expect(setDone(task('unseen', 50), [log(11, { skipped: 39 })])).toBe(false);
    expect(setDone(task('unseen', 50), [log(40)])).toBe(true);
    expect(setDone(task('review'), [log(11), log(5, { skipped: 20 })])).toBe(false);
  });

  it('a result you marked or entered yourself closes it, whatever its size', () => {
    expect(setDone(task('review'), [log(11, { source: 'manual' })])).toBe(true);
    expect(setDone(task('unseen', 50, 'freetas'), [log(11, { skipped: 39, source: 'manual' })])).toBe(true);
  });

  it('counts only the set’s own results on that day', () => {
    const logs = [log(11), log(30, { date: '2027-01-06' }), log(30, { taskId: 't2' })];
    expect(doneOn(logs, '2027-01-05', task('review'))).toBe(false);
    expect(doneOn([...logs, log(30, { id: 'b' })], '2027-01-05', task('review'))).toBe(true);
    expect([...doneIds(logs, '2027-01-05', [task('review'), { ...task('unseen', 30), id: 't2' }])]).toEqual(['t2']);
  });
});
