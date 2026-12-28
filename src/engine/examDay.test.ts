import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { Exam, PlannerState, ResultLog } from '../domain/types';
import { courseTotals, examAhead, examOn } from './examDay';

const exam = (e: Partial<Exam>): Exam =>
  ({ id: e.date!, kind: 'lba', name: 'LBA', endDate: e.date!, prepDays: 0, subjects: [], ...e }) as Exam;
const state = (exams: Exam[]): PlannerState => {
  const s = defaultState();
  s.settings.planStart = '2027-01-01';
  s.settings.courseEnd = '2027-04-30';
  s.exams = exams;
  return s;
};

describe('examOn', () => {
  const s = state([
    exam({ kind: 'pt', name: 'PT 5', date: '2027-03-11', endDate: '2027-03-12', subjects: ['050', '061'] }),
    exam({ date: '2027-06-01', subjects: ['010', '050'] }),
    exam({ date: '2027-06-02', subjects: ['021'] }),
    exam({ date: '2027-06-04', subjects: ['033'] }),
  ]);
  it('says which day of a progress test it is', () => {
    expect(examOn(s, '2027-03-11')).toEqual({ kind: 'pt', name: 'PT 5', day: 1, days: 2, subjects: ['050', '061'], tomorrow: [] });
    expect(examOn(s, '2027-03-12')).toMatchObject({ day: 2, days: 2 });
  });
  it('knows what each LBA day asks, and the next one', () => {
    expect(examOn(s, '2027-06-01')).toMatchObject({ day: 1, days: 4, subjects: ['010', '050'], tomorrow: ['021'] });
    expect(examOn(s, '2027-06-02')).toMatchObject({ day: 2, subjects: ['021'], tomorrow: [] });
  });
  it('is null on any other day', () => {
    for (const d of ['2027-03-10', '2027-03-13', '2027-06-03', '2027-06-05']) expect(examOn(s, d), d).toBeNull();
  });
});

it('counts an exam as ahead until the early afternoon of its day', () => {
  const s = state([exam({ date: '2027-06-01' })]);
  expect(examAhead(s, '2027-06-01', 7)).toBe(true);
  expect(examAhead(s, '2027-06-01', 14)).toBe(false);
  expect(examAhead(s, '2027-06-02', 7)).toBe(false);
});

it('adds up the course', () => {
  const s = state([]);
  const log = (o: Partial<ResultLog>) =>
    ({ id: 'x', bank: 'atplq', subject: '050', topics: [], mode: 'unseen', source: 'manual', ...o }) as ResultLog;
  expect(courseTotals(s)).toEqual({ questions: 0, studyDays: 0, mocks: 0, avg: null });
  s.logs = [
    log({ date: '2027-01-02', questions: 30, pct: 60 }),
    log({ date: '2027-01-02', questions: 10, pct: 100, mode: 'mock' }),
    log({ date: '2027-01-05', questions: 20 }),
  ];
  expect(courseTotals(s)).toEqual({ questions: 60, studyDays: 2, mocks: 1, avg: 70 });
});
