import { describe, expect, it } from 'vitest';
import { defaultState, resultInputOf } from '../domain/defaults';
import type { PlannerState, ResultLog } from '../domain/types';
import { SYNC_SCHEMA, type SyncPayload } from '../shared/schema';
import { plausibleAttempt, plausibleRead, suspectReasons } from './checkResults';
import { acceptAll, acceptSync, proposeSync } from './extensionBridge';

const log = (o: Partial<ResultLog>): ResultLog => ({
  id: 'freetas-a',
  date: '2026-12-01',
  bank: 'freetas',
  subject: '050',
  topics: ['050-09'],
  questions: 20,
  pct: 80,
  mode: 'review',
  source: 'extension',
  ...o,
});
const state = (logs: ResultLog[]): PlannerState => ({
  ...defaultState(),
  logs,
  settings: { ...defaultState().settings, planStart: '2026-01-01' },
});

describe('checking what the extension reads', () => {
  it('turns down sets that cannot be real', () => {
    expect(plausibleAttempt({ subject: '050', questions: 20, correct: 15 })).toBe(true);
    expect(plausibleAttempt({ subject: '050', questions: 500 })).toBe(false);
    expect(plausibleAttempt({ subject: '050', questions: 20, correct: 21 })).toBe(false);
    expect(plausibleAttempt({ subject: '050', questions: 0 })).toBe(false);
    expect(plausibleAttempt({ subject: '999', questions: 20 })).toBe(false);
    expect(plausibleRead(40, 70)).toBe(true);
    expect(plausibleRead(200, 70)).toBe(true);
    expect(plausibleRead(400, 70)).toBe(false);
    expect(plausibleRead(10, 130)).toBe(false);
  });

  it('does not offer a big jump in the figures or an impossible quiz', () => {
    const at = (d: string) => `${d}T18:00:00Z`;
    const pay = (capturedAt: string, seen: number, attempts?: SyncPayload['attempts']): SyncPayload => ({
      schema: SYNC_SCHEMA,
      source: 'atplq',
      capturedAt,
      stats: [{ subject: '050', id: '050-09-01', total: 900, seen, correctPct: 70 }],
      attempts,
    });
    const s: PlannerState = {
      ...defaultState(),
      lastSync: { atplq: at('2027-01-04') },
      bankStats: {
        ...defaultState().bankStats,
        atplq: { '050-09-01': { total: 900, seen: 10, correctPct: 70, updatedAt: at('2027-01-04') } },
      },
    };
    const p = proposeSync(s, [pay(at('2027-01-05'), 610)], '2027-01-05');
    expect(p?.rows ?? []).toHaveLength(0);
    // a long evening is offered, but only taken when you tick it yourself
    const long = proposeSync(s, [pay(at('2027-01-05'), 210)], '2027-01-05')!;
    expect(long.rows).toMatchObject([{ answered: 200, big: true }]);
    expect(acceptAll(long).rows).toEqual({});
    const usual = proposeSync(s, [pay(at('2027-01-05'), 90)], '2027-01-05')!;
    expect(usual.rows[0].big).toBeUndefined();
    expect(Object.keys(acceptAll(usual).rows)).toHaveLength(1);
    const q = proposeSync(
      s,
      [pay(at('2027-01-05'), 30, [{ id: 'x', at: at('2027-01-05'), subject: '050', questions: 20, correct: 35 }])],
      '2027-01-05',
    );
    expect(q?.rows.some((r) => r.attempt) ?? false).toBe(false);
  });

  it('flags saved results that look wrong', () => {
    const fig = log({ id: 'x123' });
    const a = log({ id: 'freetas-1', at: '2026-12-01T10:00:00Z' });
    const b = log({ id: 'freetas-2', at: '2026-12-01T10:00:00Z' });
    const future = log({ id: 'freetas-3', date: '2099-01-01' });
    const fine = log({ id: 'freetas-4', questions: 30 });
    const mine = log({ id: 'm', source: 'manual', questions: 999 });
    const s = state([fig, a, b, future, fine, mine]);
    expect(suspectReasons(s, fig).join()).toMatch(/FreeTAS figures/);
    expect(suspectReasons(s, a)).toEqual([]);
    expect(suspectReasons(s, b)).toContain('Looks like a duplicate');
    expect(suspectReasons(s, future)).toContain('In the future');
    expect(suspectReasons(s, fine)).toEqual([]);
    expect(suspectReasons(s, log({ topics: ['062-01'] }))).toContain('Topic of another subject');
    expect(suspectReasons(s, mine)).toEqual([]); // what you entered yourself is yours
  });

  it('always asks before taking over what the extension read', () => {
    expect(resultInputOf({ ...defaultState().settings, resultInput: 'auto' })).toBe('ask');
    expect(resultInputOf({ ...defaultState().settings, resultInput: 'manual' })).toBe('manual');
  });

  it('counts a set in full when you did more than planned', () => {
    const at = (h: number) => `2027-01-05T${String(h).padStart(2, '0')}:00:00Z`;
    const plan = {
      date: '2027-01-05',
      phase: 'course' as const,
      dayType: 'study' as const,
      minutesAvailable: 120,
      notes: [],
      createdAt: '',
      tasks: [
        {
          id: 't1',
          bank: 'freetas' as const,
          subject: '050' as const,
          mode: 'unseen' as const,
          topics: ['050-09'],
          questions: 15,
          minutes: 20,
          reason: '',
          steps: [],
        },
      ],
    };
    const s: PlannerState = {
      ...defaultState(),
      plans: { '2027-01-05': plan },
      lastSync: { freetas: at(6) },
      historyFrom: { freetas: at(6) },
    };
    const p = proposeSync(
      s,
      [
        {
          schema: SYNC_SCHEMA,
          source: 'freetas',
          capturedAt: at(20),
          attempts: [{ id: 'q', at: at(19), subject: '050', questions: 60, correct: 45, topics: ['050-09'] }],
        },
      ],
      '2027-01-05',
    )!;
    expect(p.rows[0]).toMatchObject({ answered: 60, taskId: 't1' });
    const after = acceptSync(s, p, acceptAll(p));
    expect(after.logs).toMatchObject([{ taskId: 't1', questions: 60, pct: 75 }]);
  });
});
