import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { PlannerState, ResultLog } from '../domain/types';
import { badges, currentRun, fullDays, longestRun, missedInARow, nextGoals, rankOf, studyChain } from './momentum';

const log = (date: string, questions: number, extra: Partial<ResultLog> = {}): ResultLog => ({
  id: date + questions + (extra.taskId ?? '') + (extra.mode ?? ''),
  date,
  bank: 'atplq',
  subject: '050',
  topics: ['050-01'],
  mode: 'unseen',
  questions,
  pct: 80,
  source: 'manual',
  ...extra,
});

function state(logs: ResultLog[], restDays: string[] = []): PlannerState {
  const s = defaultState();
  return { ...s, settings: { ...s.settings, planStart: '2027-03-01', restDays }, logs };
}

describe('momentum', () => {
  // 1 March 2027 is a Monday
  it('draws the chain of study, rest, missed and open days', () => {
    const s = state([log('2027-03-01', 20), log('2027-03-02', 20), log('2027-03-04', 30)], ['2027-03-03']);
    const [week] = studyChain(s, '2027-03-06', 1);
    expect(week.map((d) => d.kind)).toEqual(['study', 'study', 'rest', 'study', 'missed', 'open', 'future']);
    expect(week[3].questions).toBe(30);
    // days before the plan began are not counted as missed
    expect(studyChain(s, '2027-03-06', 2)[0].every((d) => d.kind === 'before')).toBe(true);
  });

  it('counts missed study days in a row, skipping rest days, until today has a result', () => {
    const s = state([log('2027-03-01', 20)], ['2027-03-03']);
    expect(missedInARow(s, '2027-03-02')).toBe(0);
    expect(missedInARow(s, '2027-03-03')).toBe(1);
    expect(missedInARow(s, '2027-03-05')).toBe(2);
    expect(missedInARow({ ...s, logs: [...s.logs, log('2027-03-05', 10)] }, '2027-03-05')).toBe(0);
    expect(missedInARow(state([]), '2027-03-05')).toBe(0);
  });

  it('does not count exam days as missed, and they do not break the run', () => {
    const s = state([log('2027-03-01', 20), log('2027-03-04', 20)]);
    s.exams = [
      { id: 'p', kind: 'pt', name: 'PT 3', date: '2027-03-02', endDate: '2027-03-03', subjects: ['050'], prepDays: 0 },
      { id: 'q', kind: 'pt', name: 'PT 4', date: '2027-03-05', endDate: '2027-03-05', subjects: ['050'], prepDays: 0 },
    ];
    expect(missedInARow(s, '2027-03-06')).toBe(0);
    expect(currentRun(s, '2027-03-04')).toBe(2);
    expect(longestRun(s, '2027-03-06')).toBe(2);
  });

  it('keeps the run over rest days and while today is still open', () => {
    const s = state([log('2027-03-01', 20), log('2027-03-02', 20), log('2027-03-04', 30)], ['2027-03-03']);
    expect(currentRun(s, '2027-03-04')).toBe(3);
    expect(currentRun(s, '2027-03-05')).toBe(3);
    expect(currentRun(s, '2027-03-06')).toBe(0);
    expect(longestRun(s, '2027-03-06')).toBe(3);
  });

  it('ranks by the stamps in the licence, not by how many questions were answered', () => {
    expect(rankOf(state([log('2027-03-01', 60000, { pct: 50 })]))).toMatchObject({ name: 'Cadet', stamps: 0, next: { at: 1, left: 1 } });
    expect(rankOf(state([]), 4)).toMatchObject({ name: 'First solo', level: 3, next: { name: 'Cross-country', at: 6, left: 2 } });
    expect(rankOf(state([]), 4).progress).toBeCloseTo(1 / 3);
    expect(rankOf(state([]), 39).next).toBeNull();
  });

  it('gives badges for ranks, runs, study days and full days, each once', () => {
    const s = state([log('2027-03-01', 60), log('2027-03-02', 60, { taskId: 't1' }), log('2027-03-04', 400)], ['2027-03-03']);
    s.plans = { '2027-03-02': { date: '2027-03-02', tasks: [{ id: 't1' } as never], notes: [] } as never };
    s.exams = [
      {
        id: 'p',
        kind: 'pt',
        name: 'PT 1',
        date: '2027-03-03',
        endDate: '2027-03-03',
        subjects: ['050'],
        prepDays: 0,
        scores: { '050': 80 },
      },
    ];
    expect(badges(s, '2027-03-04').map((x) => x.id)).toEqual(['clean1', 'rank-of-1', 'run3']);
    expect(badges(s, '2027-03-01')).toEqual([]);
  });

  it('names the next goals with what is left', () => {
    const s = state([log('2027-03-01', 60), log('2027-03-02', 60)]);
    expect(nextGoals(s, '2027-03-02')).toEqual([
      { kind: 'run', title: '3 days in a row', left: '1 more day', have: 2, need: 3 },
      { kind: 'days', title: '10 study days', left: '8 to go', have: 2, need: 10 },
      { kind: 'clean', title: 'First full day', left: '1 to go', have: 0, need: 1 },
    ]);
    // the next run is the one above the best so far
    const t = state(['01', '02', '03', '04', '08'].map((d) => log(`2027-03-${d}`, 10)));
    expect(nextGoals(t, '2027-03-08')[0]).toEqual({ kind: 'run', title: '7 days in a row', left: '6 more days', have: 1, need: 7 });
  });

  it('counts days with every planned set done, up to the day asked', () => {
    const plan = (date: string, ids: string[]) => ({ date, tasks: ids.map((id) => ({ id }) as never), notes: [] }) as never;
    const s = state([
      log('2027-03-01', 20, { taskId: 'a' }),
      log('2027-03-01', 21, { taskId: 'b' }),
      log('2027-03-02', 20, { taskId: 'c' }),
      log('2027-03-03', 20),
      log('2027-03-04', 20, { taskId: 'e' }),
    ]);
    // the 2nd has a set left, the 3rd was a day without sets
    s.plans = {
      '2027-03-01': plan('2027-03-01', ['a', 'b']),
      '2027-03-02': plan('2027-03-02', ['c', 'd']),
      '2027-03-03': plan('2027-03-03', []),
      '2027-03-04': plan('2027-03-04', ['e']),
    };
    expect(fullDays(s, '2027-03-03')).toBe(1);
    expect(fullDays(s, '2027-03-04')).toBe(2);
    expect(nextGoals(s, '2027-03-04').find((g) => g.kind === 'clean')).toMatchObject({ title: '10 full days', have: 2, need: 10 });
  });
});
