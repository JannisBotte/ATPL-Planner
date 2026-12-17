import { describe, expect, it } from 'vitest';
import { defaultState, resultInputOf } from '../domain/defaults';
import type { PlannerState, ResultLog } from '../domain/types';
import { SYNC_SCHEMA, type SyncPayload } from '../shared/schema';
import { plausibleAttempt, plausibleRead, suspectReasons } from './checkResults';
import { acceptAll, acceptSync, proposeSync } from './extensionBridge';
import { bankTotalChanges, takeTotals, typedTopicTotals, type BankCount } from './bankTotals';
import { subjectTotalOf } from '../engine/model';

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

describe('question counts from FreeTAS', () => {
  const st = (totals?: Record<string, number>, from?: Record<string, 'bank'>): PlannerState => ({
    ...defaultState(),
    settings: {
      ...defaultState().settings,
      questionTotals: totals ? { freetas: totals } : undefined,
      questionTotalsFrom: from ? { freetas: from } : undefined,
    },
  });
  const rows = [
    { id: '050-09', subject: '050', total: 40 },
    { id: '050-09-01', subject: '050', total: 25 },
    { id: '050-10', subject: '050', total: 30 },
    { id: '050-11', subject: '050', total: 99999 }, // not a real count
    { id: '062-01', subject: '050', total: 10 }, // another subject's topic
  ];

  it('offers what differs, and leaves counts you typed unticked', () => {
    const ch = bankTotalChanges(st({ '050-09': 40, '050-10': 20 }, {}), 'freetas', rows);
    expect(ch.map((c) => [c.id, c.from ?? null, c.to, c.mine])).toEqual([
      ['050', null, 70, false],
      ['050-09-01', null, 25, false],
      ['050-10', 20, 30, true],
    ]);
    // a count taken over from FreeTAS before is not yours: it follows FreeTAS
    expect(bankTotalChanges(st({ '050-10': 20 }, { '050-10': 'bank' }), 'freetas', rows).find((c) => c.id === '050-10')?.mine).toBe(false);
  });

  it('asks before taking them over, and remembers what you left out', () => {
    const at = (h: number) => `2027-01-05T${String(h).padStart(2, '0')}:00:00Z`;
    const s: PlannerState = {
      ...st({ '050-10': 20 }),
      lastSync: { freetas: at(6) },
      bankStats: { ...defaultState().bankStats, freetas: { '050-09': { total: 40, seen: 5, updatedAt: at(6) } } },
    };
    const pay: SyncPayload = {
      schema: SYNC_SCHEMA,
      source: 'freetas',
      capturedAt: at(9),
      stats: rows.map((r) => ({ ...r, subject: r.subject as '050', seen: 5 })),
    };
    const p = proposeSync(s, [pay], '2027-01-05')!;
    expect(p.quiet).toBe(false);
    expect(p.totals.map((t) => t.id)).toEqual(['050', '050-09', '050-09-01', '050-10']);
    const after = acceptSync(s, p, acceptAll(p));
    expect(after.settings.questionTotals?.freetas).toEqual({ '050': 70, '050-09': 40, '050-09-01': 25, '050-10': 20 });
    expect(after.settings.questionTotalsFrom?.freetas).toEqual({ '050': 'bank', '050-09': 'bank', '050-09-01': 'bank' });
    // the subject's count is the sum of the topics FreeTAS shows
    expect(subjectTotalOf(after, '050', 'freetas')).toEqual({ v: 70, source: 'entered' });
    expect(after.settings.questionTotalsFrom?.freetas?.['050-10']).toBeUndefined();
    // the one you kept is not offered again while FreeTAS shows the same
    expect(proposeSync(after, [{ ...pay, capturedAt: at(10) }], '2027-01-05')?.totals ?? []).toEqual([]);
    // ticked by hand: taken over
    const mine = acceptSync(s, p, { ...acceptAll(p), totals: ['050-10'] });
    expect(mine.settings.questionTotals?.freetas?.['050-10']).toBe(30);
    expect(takeTotals(s, 'freetas', []).questionTotals?.freetas).toEqual({ '050-10': 20 });
  });
  it("takes the count of the subject's current PT block, as FreeTAS's filter shows it", () => {
    const s: PlannerState = {
      ...st(),
      exams: [
        { id: 'a', kind: 'pt', name: 'PT 2', date: '2027-01-10', endDate: '2027-01-10', subjects: ['050'], prepDays: 0 },
        { id: 'b', kind: 'pt', name: 'Progress test 5', date: '2027-03-10', endDate: '2027-03-11', subjects: ['050'], prepDays: 0 },
      ],
    };
    const ptRows: BankCount[] = [
      { id: '050-09', subject: '050', total: 60, pts: { PT2: 10, PT5: 50 } },
      { id: '050-10', subject: '050', total: 17, pts: { PT2: 17 } },
      { id: '050-08', subject: '050', total: 36 },
    ];
    const to = (date: string) => Object.fromEntries(bankTotalChanges(s, 'freetas', ptRows, date).map((c) => [c.id, c.to]));
    // before PT 2: its pool; a topic not in that PT keeps all its questions
    expect(to('2027-01-05')).toEqual({ '050': 63, '050-09': 10, '050-08': 36, '050-10': 17 });
    // after PT 2, up to PT 5 and beyond: PT 5's pool
    expect(to('2027-02-01')).toMatchObject({ '050-09': 50, '050-10': 17 });
    expect(to('2027-04-01')).toMatchObject({ '050-09': 50 });
  });
});

describe('counts typed from the FreeTAS filter', () => {
  it('saves the topics as typed, removes cleared ones, and sums the subject', () => {
    const base: PlannerState = {
      ...defaultState(),
      settings: {
        ...defaultState().settings,
        questionTotals: { freetas: { '050-01': 12, '050-02': 30, '050': 42, '061-01': 7 } },
        questionTotalsFrom: { freetas: { '050-01': 'bank', '050-02': 'bank', '050': 'bank' } },
      },
    };
    const next = typedTopicTotals(base, 'freetas', '050', { '050-02': 50, '050-03': 17, '050-01': undefined, '061-02': 9, '050-04': 0 });
    expect(next.questionTotals?.freetas).toEqual({ '050-02': 50, '050-03': 17, '050': 67, '061-01': 7 });
    // typed by you now, not FreeTAS's own read
    expect(next.questionTotalsFrom?.freetas).toEqual({});
    // everything cleared: no subject count either
    expect(typedTopicTotals(base, 'freetas', '050', { '050-01': undefined, '050-02': undefined }).questionTotals?.freetas).toEqual({
      '061-01': 7,
    });
  });
});
