import { describe, expect, it } from 'vitest';
import { addDays } from '../domain/dates';
import type { PlannerState, ResultLog } from '../domain/types';
import { defaultState } from '../domain/defaults';
import { planDay } from './planner';
import { stamina } from './stamina';

const START = '2026-11-02';
/** Days of sets of an hour each, from 08:00 on; `pct` gives the score of set `i` on day `d`. */
const course = (
  days: number,
  sets: number,
  pct: (d: number, i: number) => number,
  extra: (d: number, i: number) => Partial<ResultLog> = () => ({}),
) =>
  ({
    settings: {},
    logs: Array.from({ length: days }, (_, d) =>
      Array.from({ length: sets }, (_, i) => {
        const date = addDays(START, d);
        return {
          id: `${d}-${i}`,
          date,
          bank: 'atplq',
          subject: '050',
          topics: ['050-01'],
          mode: 'unseen',
          questions: 20,
          minutes: 60,
          pct: pct(d, i),
          source: 'extension',
          at: `${date}T${String(8 + i).padStart(2, '0')}:00:00`,
          ...extra(d, i),
        } as ResultLog;
      }),
    ).flat(),
  }) as unknown as PlannerState;
const noise = (d: number, i: number) => ((d * 7 + i * 5) % 7) - 3;

describe('how long you stay sharp', () => {
  it('finds the hours after which the score falls', () => {
    const s = stamina(course(12, 5, (d, i) => (i < 3 ? 85 : 73) + noise(d, i)));
    expect(s).toMatchObject({ after: 180, days: 12 });
    expect(s!.drop).toBeGreaterThanOrEqual(10);
    expect(s!.drop).toBeLessThanOrEqual(14);
  });

  it('says nothing without a clear drop, or from a few days', () => {
    expect(stamina(course(12, 5, (d, i) => 82 + noise(d, i)))).toBeNull();
    expect(stamina(course(12, 5, (d, i) => (i < 3 ? 83 : 81) + noise(d, i)))).toBeNull();
    expect(stamina(course(5, 5, (_, i) => (i < 3 ? 85 : 73)))).toBeNull();
    expect(stamina(course(0, 0, () => 0))).toBeNull();
  });

  it('does not take a hard subject late in the day for tiredness', () => {
    const hard = (_: number, i: number) => (i < 3 ? {} : { subject: '081' as const, topics: ['081-01'] });
    // 081 is always last and always harder: its own usual score explains most of it
    expect(stamina(course(40, 5, (d, i) => (i < 3 ? 85 : 73) + noise(d, i), hard))).toBeNull();
  });

  it('puts new and hard topics first on a day longer than that, unless switched off', () => {
    const d = defaultState();
    // entered by hand: the order of the sets is known, the time of day is not
    const { logs } = course(
      12,
      5,
      (d, i) => (i < 3 ? 88 : 76) + noise(d, i),
      (d) => ({ topics: [`050-0${1 + (d % 6)}`], source: 'manual' }),
    );
    const s = {
      ...d,
      logs,
      subjectStatus: { '050': 'finished' as const, '081': 'finished' as const },
      settings: { ...d.settings, planStart: START, courseEnd: '2027-04-30' },
    };
    const learn = (timeOfDay: boolean) => ({ ...s, settings: { ...s.settings, learn: { timeOfDay } } });
    const date = addDays(START, 19);
    const kinds = (x: PlannerState) => planDay(date, x).tasks.map((t) => t.mode);
    const off = kinds(learn(false));
    expect(off[0]).toBe('review');
    expect(off).toContain('unseen');
    const on = planDay(date, learn(true));
    expect(on.tasks.every((t) => !t.when)).toBe(true);
    expect(on.tasks[0].mode).toBe('unseen');
    expect(on.notes.join(' ')).toContain('after about 3 h of study');
  });

  it('leaves out days whose order is not known', () => {
    const at = (d: number) => ({ at: `${addDays(START, d)}T20:00:00` });
    expect(stamina(course(12, 5, (_, i) => (i < 3 ? 85 : 73), at))).toBeNull();
  });
});
