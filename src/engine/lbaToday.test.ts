import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import { SUBJECT } from '../domain/syllabus';
import type { PlannerState, ResultLog, SubjectCode } from '../domain/types';
import { lbaToday } from './lbaToday';

let n = 0;
const log = (date: string, subject: SubjectCode, extra: Partial<ResultLog> = {}): ResultLog =>
  ({ id: `l${n++}`, date, bank: 'atplq', subject, topics: SUBJECT[subject].topics.map((t) => t.id), mode: 'unseen', questions: 4000, pct: 95, source: 'manual', ...extra }) as ResultLog; // prettier-ignore
const mocks = (date: string, subject: SubjectCode, pct: number) => [1, 2].map(() => log(date, subject, { mode: 'mock', topics: [], questions: 40, pct })); // prettier-ignore
const state = (logs: ResultLog[], more: Partial<PlannerState> = {}): PlannerState => ({
  ...defaultState(),
  logs,
  subjectStatus: { '010': 'finished', '050': 'finished', '081': 'finished' },
  ...more,
});
const D = '2027-03-20';

describe('if the LBA were today', () => {
  it('says nothing before the first result', () => {
    expect(lbaToday(state([]), D)).toBeNull();
  });

  it('says nothing after the last exam, also when no day says what it asked', () => {
    const lba = (date: string) => ({ id: date, kind: 'lba' as const, name: 'LBA', date, endDate: date, subjects: [], prepDays: 0 });
    const s = state([log('2027-02-01', '010')], { exams: [lba('2027-03-18'), lba('2027-03-19')] });
    expect(lbaToday(s, '2027-03-19')).not.toBeNull();
    expect(lbaToday(s, D)).toBeNull();
  });

  it('counts the likely passes, today’s results with them, and how many it was two weeks ago', () => {
    const s = state([log('2027-02-01', '010'), ...mocks('2027-02-02', '010', 93), log('2027-03-19', '050'), ...mocks(D, '050', 92)]);
    expect(lbaToday(s, D)).toMatchObject({ pass: 2, before: 1 });
    expect(lbaToday(s, '2027-02-03')).toMatchObject({ before: null });
  });

  it('puts the subjects at risk first and names the topic that helps most among those you have had', () => {
    const logs = [
      log('2027-02-01', '010'),
      ...mocks('2027-02-02', '010', 93),
      log('2027-02-01', '081', { pct: 60 }),
      log('2027-02-01', '050', { pct: 79 }),
    ];
    const now = lbaToday(state(logs), D)!;
    expect(now.rows[0]).toMatchObject({ code: '081', outlook: 'risk' });
    expect(now.rows).toHaveLength(13);
    expect(now.next!.code).toBe('081');
    const best = now.rows[0].gains[0];
    expect(now.next).toMatchObject({ topic: best.topic, points: best.points });
    // still in class, with only one other topic had
    const other = now.rows[0].gains[1].topic;
    const s = state(logs, { subjectStatus: { '010': 'finished', '050': 'finished', '081': 'inClass' } });
    s.logs = s.logs.map((l) => (l.subject === '081' ? { ...l, source: 'extension', topics: [other] } : l));
    s.settings = { ...s.settings, taughtTopics: { [other]: '2027-01-20' } };
    expect(lbaToday(s, D)!.next).toMatchObject({ code: '081', topic: other });
  });

  it('leaves out subjects already written', () => {
    const exams = [{ id: 'x', kind: 'lba', name: 'LBA day 1', date: '2027-03-01', endDate: '2027-03-01', prepDays: 0, subjects: ['010'] }, { id: 'y', kind: 'lba', name: 'LBA day 2', date: '2027-06-01', endDate: '2027-06-01', prepDays: 0, subjects: ['050'] }] as PlannerState['exams']; // prettier-ignore
    const now = lbaToday(state([log('2027-02-01', '050')], { exams }), D)!;
    expect(now.rows.some((r) => r.code === '010')).toBe(false);
  });
});
