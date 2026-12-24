import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { ResultLog } from '../domain/types';
import { doubles, mergeDoubles } from './doubles';

const own = (extra: Partial<ResultLog> = {}): ResultLog => ({
  id: 'm1',
  date: '2027-01-05',
  bank: 'atplq',
  subject: '050',
  topics: ['050-09'],
  mode: 'unseen',
  questions: 30,
  pct: 80,
  minutes: 35,
  taskId: 'u1',
  source: 'manual',
  ...extra,
});
const read = (id: string, extra: Partial<ResultLog> = {}): ResultLog => ({
  ...own({ id: `atplq-${id}`, minutes: undefined, taskId: undefined, mode: 'mixed', pct: 79 }),
  source: 'extension',
  ...extra,
});

describe('results that are in twice', () => {
  it('finds your entry and the same quiz read by the extension', () => {
    expect(doubles([own(), read('a')]).map((d) => [d.own.id, d.quizzes.map((q) => q.id)])).toEqual([['m1', ['atplq-a']]]);
    expect(doubles([own(), own({ id: 'm2', topics: ['050-02'] })])).toEqual([]);
    expect(doubles([read('a'), read('b')])).toEqual([]);
  });

  it('is careful: another score, another size or only a change in figures is not the same', () => {
    expect(doubles([own(), read('a', { pct: 60 })])).toEqual([]);
    expect(doubles([own(), read('a', { questions: 40 })])).toEqual([]);
    expect(doubles([own(), { ...read('a'), id: 'x_1' }])).toEqual([]);
  });

  it("keeps the bank's record with your set and time, and drops your entry", () => {
    const next = mergeDoubles({ ...defaultState(), logs: [own(), read('a'), own({ id: 'm3', date: '2027-01-06' })] });
    expect(next.logs.map((l) => l.id)).toEqual(['atplq-a', 'm3']);
    expect(next.logs[0]).toMatchObject({ pct: 79, minutes: 35, taskId: 'u1', closed: true, mode: 'unseen' });
    expect(next.deletedLogs).toEqual(['m1']);
    expect(doubles(next.logs)).toEqual([]);
  });
});
