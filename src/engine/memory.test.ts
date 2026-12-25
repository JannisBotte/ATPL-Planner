import { describe, expect, it } from 'vitest';
import { addDays } from '../domain/dates';
import { defaultState } from '../domain/defaults';
import type { PlannerState, SubjectCode } from '../domain/types';
import { climb, gapFor, HOLD_MAX, HOLD_MIN, holds } from './memory';
import { buildModel } from './model';
import { nextDue } from './review';

const D0 = '2027-01-04';
const topic = (id: string, practices: [number, number | null][], questions = 20) => ({
  id,
  subject: id.slice(0, 3) as SubjectCode,
  practices: practices.map(([day, pct]) => ({ date: addDays(D0, day), pct, questions })),
});
const by = (ts: ReturnType<typeof topic>[], id: string, s = defaultState()) => holds(s, ts).topics.get(id)!.by;
// reviews at just the planned gaps
const well = (id: string) => topic(id, [[0, 80], [1, 100], [8, 100], [38, 100]]); // prettier-ignore
const badly = (id: string) => topic(id, [[0, 80], [1, 78], [4, 50], [5, 78], [8, 50]]); // prettier-ignore

describe('how long a topic stays', () => {
  it('leaves the gaps alone without reviews, and nearly alone after one', () => {
    expect(holds(defaultState(), [topic('050-01', [[0, 90]])]).topics.size).toBe(0);
    const one = by([topic('050-01', [[0, 80], [1, 100]])], '050-01'); // prettier-ignore
    expect(one).toBeGreaterThan(1);
    expect(one).toBeLessThan(1.25);
  });
  it('makes them longer where reviews go well and shorter where they do not', () => {
    const ts = [well('050-01'), badly('061-01')];
    expect(by(ts, '050-01')).toBeGreaterThan(1.1);
    expect(by(ts, '061-01')).toBeLessThan(0.95);
  });
  it('takes a topic without its own reviews from its subject', () => {
    const ts = [badly('061-01'), badly('061-02'), topic('061-03', [[0, 80]]), well('050-01'), topic('050-02', [[0, 80]])];
    expect(by(ts, '061-03')).toBeLessThan(by(ts, '050-02'));
  });
  it('holds an early pass for no evidence that a topic fades', () => {
    const early = topic('050-01', [[0, 80], [1, 90], [5, 85]]); // prettier-ignore
    const onTime = topic('050-01', [[0, 80], [1, 90], [8, 85]]); // prettier-ignore
    expect(climb(early).reviews.at(-1)).toMatchObject({ planned: 7, gap: 4 });
    expect(by([early], '050-01')).toBeCloseTo(by([onTime], '050-01'), 1);
  });
  it('stays within its limits', () => {
    const many = (id: string, f: (id: string) => ReturnType<typeof topic>) => Array.from({ length: 13 }, (_, i) => f(`${id}-${i + 10}`));
    expect(by(many('050', well), '050-10')).toBeLessThanOrEqual(HOLD_MAX);
    expect(by(many('050', badly), '050-10')).toBeGreaterThanOrEqual(HOLD_MIN);
  });
  it('never plans under a day', () => {
    expect(gapFor(1, 0.6)).toBe(1);
    expect(gapFor(7, 1.3)).toBe(9);
    expect(gapFor(7)).toBe(7);
  });
  it('is off with the switch and with gaps of your own', () => {
    const s = defaultState();
    const off = { ...s, settings: { ...s.settings, learn: { memory: false } } };
    const own = { ...s, settings: { ...s.settings, review: { preset: 'standard' as const, intervals: [2, 4, 8] } } };
    expect(holds(off, [well('050-01')]).topics.size).toBe(0);
    expect(holds(own, [well('050-01')]).topics.size).toBe(0);
  });
  it('moves the next review', () => {
    const s = defaultState();
    const state = (learn?: { memory: boolean }): PlannerState => ({
      ...s,
      settings: { ...s.settings, learn },
      logs: badly('061-01').practices.map((p, i) => ({
        id: `l${i}`,
        date: p.date,
        bank: 'atplq',
        subject: '061',
        topics: ['061-01'],
        mode: 'review',
        questions: 40,
        pct: i === 4 ? 100 : p.pct!,
        source: 'manual',
      })),
    });
    const due = (x: PlannerState) => nextDue(buildModel(x, '2027-02-01').topics['061-01'], null)!.date;
    expect(due(state()) < due(state({ memory: false }))).toBe(true);
  });
});
