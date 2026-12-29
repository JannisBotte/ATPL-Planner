import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { Exam, PlannerState, ResultLog } from '../domain/types';
import { courseTotals, examAhead, examOn, pastExams, scoresToAsk } from './examDay';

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

describe('scoresToAsk', () => {
  const pt = (e: Partial<Exam>) => exam({ kind: 'pt', name: 'PT 3', subjects: ['050', '061'], ...e });
  const s = state([
    pt({ name: 'PT 2', date: '2027-01-15' }),
    pt({ date: '2027-03-11' }),
    pt({ date: '2027-03-12', subjects: ['081'] }),
    exam({ date: '2027-06-01' }),
  ]);
  const name = (d: string, h = 9) => scoresToAsk(s, d, h)?.name ?? null;
  it('asks from the afternoon of the last day for two weeks', () => {
    expect(name('2027-03-11', 16)).toBeNull(); // the test goes on tomorrow, and PT 2 is long over
    expect(name('2027-03-12', 9)).toBeNull();
    expect(name('2027-03-12', 16)).toBe('PT 3');
    expect(name('2027-03-26')).toBe('PT 3');
    expect(name('2027-03-27')).toBeNull();
    expect(scoresToAsk(s, '2027-03-13', 9)!.subjects).toEqual(['050', '061', '081']);
  });
  it('waits longer for the LBA', () => expect(name('2027-07-10')).toBe('LBA'));
  it('is quiet once a score is in', () => {
    const done = { ...s, exams: s.exams.map((e) => (e.date === '2027-03-12' ? { ...e, scores: { '081': 80 } } : e)) };
    expect(scoresToAsk(done, '2027-03-13', 9)).toBeNull();
  });
  it('lists the exams before a date, the latest first', () => {
    expect(pastExams(s, '2027-03-13').map((p) => p.name)).toEqual(['PT 3', 'PT 2']);
  });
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
