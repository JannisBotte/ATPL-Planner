import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { PlannerState, ResultLog } from '../domain/types';
import { gainOf, licence, newlyReady, nextStamp, stampsOf } from './licence';
import { subjectTotalOf } from './model';

const exam = (kind: 'pt' | 'lba', date: string, scores: Record<string, number>) => ({
  id: kind + date,
  kind,
  name: kind === 'pt' ? 'PT 1' : 'LBA day 1',
  date,
  endDate: date,
  subjects: Object.keys(scores),
  scores,
  prepDays: 0,
});
const log = (subject: string, questions: number, pct: number) =>
  ({
    id: subject,
    date: '2027-01-10',
    bank: 'atplq',
    subject,
    topics: [],
    mode: 'unseen',
    questions,
    pct,
    source: 'manual',
  }) as unknown as ResultLog;
const state = (over: Partial<PlannerState>) => ({ ...defaultState(), exams: [], ...over }) as PlannerState;
const of = (s: PlannerState, code: string) => licence(s).find((x) => x.code === code)!;

describe('licence', () => {
  it('has one field per subject, all open at the start', () => {
    const l = licence(state({}));
    expect(l).toHaveLength(13);
    expect(l.every((x) => x.stage === 'open')).toBe(true);
  });
  it('is stamped by a passed progress test, not by one under the pass mark', () => {
    const s = state({ exams: [exam('pt', '2027-01-20', { '050': 86, '010': 70 })] as never, logs: [log('010', 40, 70)] });
    expect(of(s, '050')).toMatchObject({ stage: 'pt', pct: 86, exam: { name: 'PT 1' } });
    expect(of(s, '010').stage).toBe('started');
  });
  it('goes on to exam-ready by your results and to the LBA exam', () => {
    const s = state({ exams: [exam('pt', '2027-01-20', { '050': 86 })] as never });
    s.logs = [log('050', subjectTotalOf(s, '050', 'atplq').v, 90)];
    expect(of(s, '050').stage).toBe('ready');
    s.exams = [...s.exams, exam('lba', '2027-06-01', { '050': 88 }) as never, exam('lba', '2027-06-02', { '010': 60 }) as never];
    expect(of(s, '050')).toMatchObject({ stage: 'lba', pct: 88 });
    expect(of(s, '010').stage).toBe('open');
  });
  it('counts one stamp for the progress test, a second for being ready and a third for the LBA, whatever the order', () => {
    const s = state({ exams: [exam('pt', '2027-01-20', { '050': 86, '010': 90 }), exam('lba', '2027-06-01', { '050': 88 })] as never });
    expect(stampsOf(s).map((x) => [x.code, x.kind, x.worth])).toEqual([
      ['010', 'pt', 1],
      ['050', 'pt', 1],
      ['050', 'lba', 2],
    ]);
  });
  it('keeps the exam-ready stamp when a later score is lower', () => {
    const s = state({});
    s.logs = [log('050', subjectTotalOf(s, '050', 'atplq').v, 90)];
    expect(newlyReady(s)).toEqual({ '050': '2027-01-10' });
    const later = { ...s, settings: { ...s.settings, ready: newlyReady(s) }, logs: [{ ...s.logs[0], pct: 60 }] };
    expect(newlyReady(later)).toEqual({});
    expect(of(later, '050').stage).toBe('ready');
    expect(stampsOf(later)).toEqual([{ code: '050', kind: 'ready', date: '2027-01-10', worth: 2 }]);
  });
  it('names the subject closest to its next stamp', () => {
    const s = state({ logs: [log('010', 40, 70), log('050', 300, 80)] });
    expect(nextStamp(s)!.code).toBe('050');
    expect(nextStamp(state({}))).toBeNull();
  });
  it('says what a result changed for its subject', () => {
    const more = { ...log('050', 30, 100), id: 'b', date: '2027-01-11' };
    const s = state({ logs: [log('050', 30, 60), more] });
    const g = gainOf(s, more);
    expect(g.before).toBeCloseTo(60);
    expect(g.after!).toBeGreaterThan(g.before!);
  });
});
