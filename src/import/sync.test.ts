import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import { exportState, importState } from './jsonBackup';
import { acceptAll, acceptSync, applySync, proposeSync } from './extensionBridge';
import { doneExtras, extraSets } from '../engine/extra';
import { doneOn } from '../engine/setDone';
import type { DayPlan, PlannerState, ResultLog } from '../domain/types';
import { mergeStates } from '../sync/merge';
import { SYNC_SCHEMA, type SyncPayload } from '../shared/schema';

const payload = (seen: number, pct: number, at: string): SyncPayload => ({
  schema: SYNC_SCHEMA,
  source: 'atplq',
  capturedAt: at,
  stats: [{ subject: '050', id: '050-09-01', total: 115, seen, correctPct: pct }],
});

describe('extension bridge', () => {
  it('stores bank stats and turns new answers into a result log', () => {
    let s = applySync(defaultState(), payload(40, 80, '2027-01-04T18:00:00Z'), '2027-01-04');
    expect(s.bankStats.atplq['050-09-01']).toMatchObject({ total: 115, seen: 40 });
    expect(s.logs).toHaveLength(0); // the first snapshot is the baseline
    s = applySync(s, payload(60, 75, '2027-01-05T18:00:00Z'), '2027-01-05');
    expect(s.logs).toHaveLength(1);
    // 32 correct of 40 before, 45 of 60 after: 13 of the 20 new answers correct
    expect(s.logs[0]).toMatchObject({ questions: 20, pct: 65, subtopics: ['050-09-01'], source: 'extension' });
  });

  it('ignores unknown ids, wrong schemas and older snapshots', () => {
    const s0 = applySync(defaultState(), payload(40, 80, '2027-01-05T18:00:00Z'), '2027-01-05');
    expect(applySync(s0, payload(10, 80, '2027-01-04T18:00:00Z'), '2027-01-05').bankStats.atplq['050-09-01'].seen).toBe(40);
    expect(applySync(s0, { ...payload(50, 80, '2027-01-06T00:00:00Z'), schema: 99 }, '2027-01-06')).toBe(s0);
    const bad = applySync(
      defaultState(),
      { ...payload(1, 1, 'x'), stats: [{ subject: '050', id: '999-01', total: 1, seen: 1 }] },
      '2027-01-05',
    );
    expect(Object.keys(bad.bankStats.atplq)).toHaveLength(0);
  });
});

describe('confirming new results', () => {
  const D = '2027-01-05';
  const withPlan = (s: PlannerState): PlannerState => {
    const plan: DayPlan = {
      date: D,
      phase: 'course',
      dayType: 'study',
      minutesAvailable: 120,
      notes: [],
      createdAt: '',
      tasks: [
        { id: 't1', bank: 'atplq', subject: '050', mode: 'review', topics: ['050-09'], questions: 30, minutes: 40, reason: '', steps: [] },
        { id: 't2', bank: 'atplq', subject: '050', mode: 'preview', topics: ['050-10'], questions: 10, minutes: 10, reason: '', steps: [] },
      ],
    };
    return { ...s, plans: { [D]: plan } };
  };
  const read = (at: string, rows: [string, number, number, number?][]): SyncPayload => ({
    schema: SYNC_SCHEMA,
    source: 'atplq',
    capturedAt: at,
    stats: rows.map(([id, total, seen, correctPct]) => ({ subject: '050', id, total, seen, correctPct })),
  });

  it('adds to a set read or entered in part before, and counts your own entry since the last read once', () => {
    const base = applySync(withPlan(defaultState()), read(`${D}T08:00:00Z`, [['050-09-01', 100, 10, 80]]), D);
    // two reads of the same set: both stay
    let s = applySync(base, read(`${D}T09:00:00Z`, [['050-09-01', 100, 22, 80]]), D);
    s = applySync(s, read(`${D}T10:00:00Z`, [['050-09-01', 100, 40, 80]]), D);
    expect(s.logs.map((l) => [l.questions, l.taskId])).toEqual([
      [12, 't1'],
      [18, 't1'],
    ]);
    const round = (at: string, questions: number): ResultLog => ({
      id: 'r',
      date: D,
      at,
      bank: 'atplq',
      subject: '050',
      topics: ['050-09'],
      mode: 'review',
      questions,
      pct: 80,
      minutes: 15,
      round: true,
      taskId: 't1',
      source: 'manual',
    });
    const after = read(`${D}T11:00:00Z`, [['050-09-01', 100, 25, 80]]);
    // a round entered before the last read is not in the new figures
    s = applySync({ ...base, logs: [round(`${D}T07:00:00Z`, 12)] }, after, D);
    expect(s.logs.map((l) => l.questions)).toEqual([12, 15]);
    // one entered since is: it goes, for good, and leaves its time
    s = applySync({ ...base, logs: [round(`${D}T09:30:00Z`, 12)] }, after, D);
    expect(s.logs).toHaveLength(1);
    expect(s.logs[0]).toMatchObject({ questions: 15, minutes: 15, taskId: 't1', source: 'extension' });
    expect(s.logs[0].closed).toBeUndefined();
    expect(s.deletedLogs).toContain('r');
    // repeated questions do not show in the bank's figures: your entry tells more and stays
    s = applySync({ ...base, logs: [round(`${D}T09:30:00Z`, 25)] }, after, D);
    expect(s.logs.map((l) => l.id)).toEqual(['r']);
  });

  it('a first read is a baseline without results', () => {
    const p = proposeSync(
      defaultState(),
      [
        read('2027-01-04T10:00:00Z', [
          ['050-09-01', 100, 40, 80],
          ['050-09-02', 50, 10],
        ]),
      ],
      D,
    )!;
    expect(p.rows).toEqual([]);
    expect(p.baseline).toEqual([{ bank: 'atplq', topics: 2, seen: 50 }]);
    const s = acceptSync(defaultState(), p, acceptAll(p));
    expect(s.logs).toEqual([]);
    expect(s.bankStats.atplq['050-09-01'].seen).toBe(40);
  });

  it('suggests new answers with their score and the set of today they belong to', () => {
    const base = withPlan(
      applySync(
        defaultState(),
        read('2027-01-04T10:00:00Z', [
          ['050-09-01', 100, 40, 80],
          ['050-09-02', 50, 10, 50],
          ['050-09', 150, 50],
        ]),
        D,
      ),
    );
    const p = proposeSync(
      base,
      [
        read('2027-01-05T18:00:00Z', [
          ['050-09-01', 100, 60, 75],
          ['050-09-02', 50, 20, 60],
          ['050-09', 150, 80],
        ]),
      ],
      D,
    )!;
    // the topic row (30 answers) is the sum of its subtopics and is not counted again
    expect(p.rows.map((r) => [r.id, r.answered, r.pct, r.taskId])).toEqual([
      ['050-09-01', 20, 65, 't1'],
      ['050-09-02', 10, 70, 't1'],
    ]);
    expect(p.tasks.map((t) => t.id)).toEqual(['t1']);
    const s = acceptSync(base, p, acceptAll(p));
    expect(s.logs).toHaveLength(1);
    expect(s.logs[0]).toMatchObject({
      taskId: 't1',
      mode: 'review',
      questions: 30,
      pct: 67,
      subtopics: ['050-09-01', '050-09-02'],
      at: '2027-01-05T18:00:00Z',
    });
  });

  it('answers not chosen move the figures on but are not offered again', () => {
    const base = withPlan(applySync(defaultState(), read('2027-01-04T10:00:00Z', [['050-09-01', 100, 40, 80]]), D));
    const p = proposeSync(base, [read('2027-01-05T18:00:00Z', [['050-09-01', 100, 60, 75]])], D)!;
    const s = acceptSync(base, p, { rows: {}, exams: false, timetable: false });
    expect(s.logs).toEqual([]);
    expect(s.bankStats.atplq['050-09-01'].seen).toBe(60);
    expect(proposeSync(s, p.payloads, D)).toBeNull();
  });

  it('counts answers as extra practice when chosen so', () => {
    const base = withPlan(applySync(defaultState(), read('2027-01-04T10:00:00Z', [['050-09-01', 100, 40, 80]]), D));
    const p = proposeSync(base, [read('2027-01-05T18:00:00Z', [['050-09-01', 100, 60, 75]])], D)!;
    const s = acceptSync(base, p, { rows: { 'atplq:050-09-01': { taskId: null } }, exams: true, timetable: true });
    expect(s.logs[0]).toMatchObject({ mode: 'unseen', taskId: undefined, questions: 20 });
  });

  it('lists new exams and lessons, and stays quiet when only totals changed', () => {
    const base = applySync(defaultState(), read('2027-01-04T10:00:00Z', [['050-09-01', 100, 40]]), D);
    const exam = {
      id: 'pt1',
      kind: 'pt' as const,
      name: 'PT 1',
      date: '2027-02-01',
      endDate: '2027-02-01',
      subjects: ['050' as const],
      prepDays: 3,
    };
    const p = proposeSync(base, [{ ...read('2027-01-05T10:00:00Z', [['050-09-01', 120, 40]]), exams: [exam] }], D)!;
    expect(p.exams).toEqual([exam]);
    expect(p.quiet).toBe(false);
    expect(acceptSync(base, p, { rows: {}, exams: false, timetable: false }).exams).toEqual([]);
    const q = proposeSync(base, [read('2027-01-05T10:00:00Z', [['050-09-01', 120, 40]])], D)!;
    expect(q.quiet).toBe(true);
  });
});

describe('backup and device merge', () => {
  it('round-trips a backup', () => {
    const s = {
      ...defaultState(),
      exams: [
        { id: 'e', kind: 'pt' as const, name: 'PT1', date: '2027-01-10', endDate: '2027-01-10', subjects: ['050' as const], prepDays: 3 },
      ],
    };
    expect(importState(exportState(s))).toEqual(s);
    expect(() => importState('{"foo":1}')).toThrow();
  });

  it('keeps results from both devices and respects deletions', () => {
    const base = defaultState();
    const log = (id: string) => ({
      id,
      date: '2027-01-04',
      bank: 'atplq' as const,
      subject: '050' as const,
      topics: [],
      mode: 'unseen' as const,
      questions: 10,
      source: 'manual' as const,
    });
    const a = { ...base, updatedAt: '2027-01-04T10:00:00Z', logs: [log('a'), log('gone')] };
    const b = {
      ...base,
      updatedAt: '2027-01-04T12:00:00Z',
      logs: [log('b')],
      deletedLogs: ['gone'],
      settings: { ...base.settings, name: 'B' },
    };
    const m = mergeStates(a, b);
    expect(m.logs.map((l) => l.id).sort()).toEqual(['a', 'b']);
    expect(m.settings.name).toBe('B');
  });
});

describe('quizzes from the bank history', () => {
  const atDay = (d: string, hh: number) => new Date(`${d}T${String(hh).padStart(2, '0')}:00:00`).toISOString();
  const base = (): PlannerState => {
    const s = defaultState();
    // FreeTAS's counts are already yours: nothing to offer there
    s.settings.questionTotals = { freetas: { '050': 200, '050-09': 200 } };
    const plan: DayPlan = {
      date: '2027-01-04',
      phase: 'course',
      dayType: 'study',
      minutesAvailable: 120,
      notes: [],
      createdAt: '',
      tasks: [
        {
          id: 'y1',
          bank: 'freetas',
          subject: '050',
          mode: 'review',
          topics: ['050-09'],
          questions: 20,
          minutes: 30,
          reason: '',
          steps: [],
        },
      ],
    };
    return {
      ...s,
      plans: { '2027-01-04': plan },
      lastSync: { freetas: atDay('2027-01-04', 8) },
      bankStats: { ...s.bankStats, freetas: { '050-09': { total: 200, seen: 50, updatedAt: atDay('2027-01-04', 8) } } },
    };
  };
  const read = (capturedAt: string, attempts: SyncPayload['attempts'], seen = 90): SyncPayload => ({
    schema: SYNC_SCHEMA,
    source: 'freetas',
    capturedAt,
    stats: [{ subject: '050', id: '050-09', total: 200, seen }],
    attempts,
  });

  it('offers each quiz on the day and at the time it was taken, not the change in figures', () => {
    const p = proposeSync(
      base(),
      [
        read(atDay('2027-01-05', 9), [
          { id: 'q2', at: atDay('2027-01-05', 7), subject: '050', questions: 20, correct: 15, topics: ['050-09'], kind: 'practice' },
          { id: 'q1', at: atDay('2027-01-04', 21), subject: '050', questions: 20, correct: 18, topics: ['050-09'], kind: 'practice' },
          { id: 'q0', at: atDay('2027-01-04', 7), subject: '050', questions: 20, correct: 10 }, // before the last read
        ]),
      ],
      '2027-01-05',
    )!;
    expect(p.rows.map((r) => [r.attempt?.id, r.date, r.answered, r.pct])).toEqual([
      ['freetas-q1', '2027-01-04', 20, 90],
      ['freetas-q2', '2027-01-05', 20, 75],
    ]);
    // the quiz of the evening before counts as that day's set
    expect(p.rows[0].taskId).toBe('y1');
    const s = acceptSync(base(), p, acceptAll(p));
    expect(s.logs.map((l) => [l.id, l.date, l.at, l.taskId ?? null])).toEqual([
      ['freetas-q1', '2027-01-04', atDay('2027-01-04', 21), 'y1'],
      ['freetas-q2', '2027-01-05', atDay('2027-01-05', 7), null],
    ]);
    expect(s.bankStats.freetas['050-09'].seen).toBe(90);
    // read again (here or on another device): nothing new
    expect(proposeSync(s, [read(atDay('2027-01-05', 10), p.payloads[0].attempts)], '2027-01-05')).toBeNull();
  });

  it('does not bring back a deleted quiz, and leaves out quizzes before the first read', () => {
    const quiz = { id: 'q9', at: atDay('2027-01-05', 7), subject: '050' as const, questions: 10, correct: 5 };
    const gone = { ...base(), deletedLogs: ['freetas-q9'] };
    expect(proposeSync(gone, [read(atDay('2027-01-05', 9), [quiz], 50)], '2027-01-05')).toMatchObject({ rows: [], quiet: true });
    const fresh = defaultState();
    const p = proposeSync(fresh, [read(atDay('2027-01-05', 9), [quiz])], '2027-01-05')!;
    expect(p.rows).toHaveLength(0);
    expect(p.baseline).toHaveLength(1);
  });

  it('a mock exam counts as a mock, and an empty history still stops answers from figure changes', () => {
    const p = proposeSync(
      base(),
      [
        read(atDay('2027-01-05', 9), [
          { id: 'e1', at: atDay('2027-01-05', 8), subject: '050', questions: 84, correct: 70, kind: 'exam', name: 'Progress test 3' },
        ]),
      ],
      '2027-01-05',
    )!;
    const s = acceptSync(base(), p, acceptAll(p));
    expect(s.logs[0]).toMatchObject({ mode: 'mock', name: 'Progress test 3', pct: 83 });
    const none = proposeSync(base(), [read(atDay('2027-01-05', 9), [])], '2027-01-05')!;
    expect(none.rows).toHaveLength(0);
    expect(none.quiet).toBe(true);
  });
  it('keeps right and wrong answers, unanswered questions and the answers per subtopic of a quiz', () => {
    const p = proposeSync(
      base(),
      [
        read(atDay('2027-01-05', 9), [
          {
            id: 'd1',
            at: atDay('2027-01-05', 8),
            subject: '050',
            questions: 19,
            correct: 14,
            skipped: 1,
            topics: ['050-09'],
            subtopics: ['050-09-01', '050-09-02'],
            parts: [
              { id: '050-09-01', questions: 15, correct: 12 },
              { id: '050-09-02', questions: 4, correct: 2 },
              { id: '010-01', questions: 3, correct: 3 }, // another subject: left out
              { id: '050-09-03', questions: 2, correct: 5 }, // does not add up: left out
            ],
          },
        ]),
      ],
      '2027-01-05',
    )!;
    const s = acceptSync(base(), p, acceptAll(p));
    expect(s.logs.at(-1)).toMatchObject({
      questions: 19,
      correct: 14,
      skipped: 1,
      pct: 74,
      parts: [
        { id: '050-09-01', questions: 15, correct: 12 },
        { id: '050-09-02', questions: 4, correct: 2 },
      ],
    });
  });
});

describe('quizzes arriving late or left out', () => {
  const at = (h: number) => new Date(`2027-01-05T${String(h).padStart(2, '0')}:00:00`).toISOString();
  const pay = (capturedAt: string, attempts: SyncPayload['attempts']): SyncPayload => ({
    schema: SYNC_SCHEMA,
    source: 'freetas',
    capturedAt,
    stats: [],
    attempts,
  });
  const q = (id: string, h: number) => ({ id, at: at(h), subject: '050' as const, questions: 10, correct: 8 });
  const start = (): PlannerState => {
    const s = defaultState();
    return {
      ...s,
      lastSync: { freetas: at(6) },
      bankStats: { ...s.bankStats, freetas: { '050-09': { total: 9, seen: 1, updatedAt: at(6) } } },
    };
  };

  it('offers a quiz synced late from another device, and does not offer a left-out one again', () => {
    let s = start();
    const p1 = proposeSync(s, [pay(at(12), [q('a', 9), q('b', 10)])], '2027-01-05')!;
    s = acceptSync(s, p1, { rows: { [p1.rows[0].key]: { taskId: null } }, exams: false, timetable: false });
    expect(s.logs.map((l) => l.id)).toEqual(['freetas-a']);
    expect(s.deletedLogs).toContain('freetas-b');
    expect(s.historyFrom?.freetas).toBe(at(6));
    // later: quiz c from 11:00 arrives (taken on the iPad), b is still there
    const p2 = proposeSync(s, [pay(at(15), [q('a', 9), q('b', 10), q('c', 11)])], '2027-01-05')!;
    expect(p2.rows.map((r) => r.attempt?.id)).toEqual(['freetas-c']);
  });

  it('keeps the earlier history start when two devices are merged', () => {
    const a = { ...start(), historyFrom: { freetas: at(6) } };
    const b = { ...start(), updatedAt: '2099-01-01T00:00:00Z', historyFrom: { freetas: at(8) } };
    expect(mergeStates(a, b).historyFrom?.freetas).toBe(at(6));
  });
});

describe('a bank known only by its tests (ATPLQ reports)', () => {
  const at = (d: string, h: number) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).toISOString();
  const pay = (capturedAt: string, attempts: SyncPayload['attempts']): SyncPayload => ({
    schema: SYNC_SCHEMA,
    source: 'atplq',
    capturedAt,
    attempts,
  });
  const t = (id: string, d: string, h: number, extra = {}) => ({
    id,
    at: at(d, h),
    subject: '021' as const,
    questions: 100,
    correct: 81,
    ...extra,
  });

  it('starts quietly, then offers each new test once at its own time', () => {
    let s = defaultState();
    const p0 = proposeSync(s, [pay(at('2027-01-04', 12), [t('1', '2027-01-04', 10)])], '2027-01-04')!;
    expect(p0).toMatchObject({ rows: [], quiet: true });
    s = acceptSync(s, p0, acceptAll(p0));
    expect(s.historyFrom?.atplq).toBe(at('2027-01-04', 12));
    const p1 = proposeSync(
      s,
      [pay(at('2027-01-05', 9), [t('1', '2027-01-04', 10), t('2', '2027-01-04', 22), t('3', '2027-01-05', 8, { partial: true })])],
      '2027-01-05',
    )!;
    expect(p1.rows.map((r) => [r.attempt?.id, r.date, r.pct])).toEqual([
      ['atplq-2', '2027-01-04', 81],
      ['atplq-3', '2027-01-05', 81],
    ]);
  });
});

describe('a review done as two ATPLQ tests', () => {
  const at = (h: number) => new Date(`2027-01-05T${String(h).padStart(2, '0')}:00:00`).toISOString();
  const state = (): PlannerState => {
    const s = defaultState();
    const task = (id: string, mode: 'review' | 'unseen') => ({
      id,
      bank: 'atplq' as const,
      subject: '050' as const,
      mode,
      topics: ['050-09'],
      questions: 40,
      minutes: 40,
      reason: '',
      steps: [],
    });
    const plan: DayPlan = {
      date: '2027-01-05',
      phase: 'course',
      dayType: 'study',
      minutesAvailable: 120,
      notes: [],
      createdAt: '',
      tasks: [task('r1', 'review'), task('u1', 'unseen')],
    };
    return {
      ...s,
      plans: { '2027-01-05': plan },
      lastSync: { atplq: at(7) },
      historyFrom: { atplq: at(7) },
      // test 1 (the wrong answers) came in an earlier read
      logs: [
        {
          id: 'atplq-t1',
          date: '2027-01-05',
          bank: 'atplq',
          subject: '050',
          topics: ['050-09'],
          mode: 'review',
          questions: 8,
          taskId: 'r1',
          source: 'extension',
        },
      ],
    };
  };
  const pay = (attempts: SyncPayload['attempts']): SyncPayload => ({ schema: SYNC_SCHEMA, source: 'atplq', capturedAt: at(12), attempts });
  const quiz = (id: string, h: number) => ({ id, at: at(h), subject: '050' as const, questions: 32, correct: 25, topics: ['050-09'] });

  it('counts the second test as the same set, and a third one no more', () => {
    const p = proposeSync(state(), [pay([quiz('t2', 9), quiz('t3', 10)])], '2027-01-05')!;
    expect(p.rows.map((r) => r.taskId)).toEqual(['r1', 'u1']);
  });
  it('a test over your bookmarks belongs to the review and takes the place of none of its tests', () => {
    const p = proposeSync(state(), [pay([{ ...quiz('b1', 8), marked: true }, quiz('t2', 9), quiz('t3', 10)])], '2027-01-05')!;
    expect(p.rows.map((r) => [r.taskId, !!r.attempt?.marked])).toEqual([
      ['r1', true],
      ['r1', false],
      ['u1', false],
    ]);
  });
});

describe('a quiz read again, more fully', () => {
  const at = (h: number) => new Date(`2027-01-05T${String(h).padStart(2, '0')}:00:00`).toISOString();
  const state = (): PlannerState => {
    const s = defaultState();
    const plan: DayPlan = {
      date: '2027-01-05',
      phase: 'course',
      dayType: 'study',
      minutesAvailable: 120,
      notes: [],
      createdAt: '',
      tasks: [
        { id: 'r1', bank: 'atplq', subject: '050', mode: 'review', topics: ['050-09'], questions: 80, minutes: 80, reason: '', steps: [] },
      ],
    };
    return { ...s, plans: { '2027-01-05': plan }, lastSync: { atplq: at(7) }, historyFrom: { atplq: at(7) } };
  };
  const pay = (attempts: SyncPayload['attempts'], h = 12): SyncPayload => ({
    schema: SYNC_SCHEMA,
    source: 'atplq',
    capturedAt: at(h),
    attempts,
  });
  const quiz = (extra: Partial<NonNullable<SyncPayload['attempts']>[number]> = {}) => ({
    id: 't1',
    at: at(9),
    subject: '050' as const,
    questions: 11,
    correct: 8,
    topics: ['050-09'],
    ...extra,
  });
  const take = (s: PlannerState, p: SyncPayload) => {
    const prop = proposeSync(s, [p], '2027-01-05');
    return prop ? acceptSync(s, prop, acceptAll(prop)) : s;
  };

  it('a dashboard line first, then the test’s report: the result takes the report’s figures and stays with its set', () => {
    // the dashboard knows the test's size and a rounded score; the report what was answered
    let s = take(state(), pay([quiz({ questions: 75, correct: 54, partial: true })]));
    expect(s.logs).toHaveLength(1);
    expect(s.logs[0]).toMatchObject({ questions: 75, taskId: 'r1' });
    s = take(s, pay([quiz({ skipped: 64 })], 13));
    expect(s.logs).toHaveLength(1);
    expect(s.logs[0]).toMatchObject({ id: 'atplq-t1', questions: 11, correct: 8, pct: 73, skipped: 64, taskId: 'r1', mode: 'review' });
  });

  it('takes the subtopics when they come later, and a dashboard line never undoes a report', () => {
    let s = take(state(), pay([quiz()]));
    const parts = [
      { id: '050-09-01', questions: 6, correct: 5 },
      { id: '050-09-02', questions: 5, correct: 3 },
    ];
    s = take(s, pay([quiz({ parts, subtopics: ['050-09-01', '050-09-02'] })], 13));
    expect(s.logs[0]).toMatchObject({ questions: 11, correct: 8, parts, subtopics: ['050-09-01', '050-09-02'] });
    const before = s.logs[0];
    s = take(s, pay([quiz({ questions: 75, correct: 54, partial: true })], 14));
    expect(s.logs[0]).toEqual(before);
  });

  it('keeps the figures you corrected by hand, and still takes subtopics where they agree', () => {
    let s = take(state(), pay([quiz()]));
    const fixed = { ...s.logs[0], questions: 9, correct: 8, pct: 89, minutes: 20, edited: at(12) };
    const parts = [{ id: '050-09-01', questions: 6, correct: 5 }];
    const again = take({ ...s, logs: [fixed] }, pay([quiz({ parts, subtopics: ['050-09-01'], minutes: 31 })], 13));
    expect(again.logs).toEqual([fixed]);
    // only the minutes were changed: the figures agree, so the subtopics come
    s = take(
      { ...s, logs: [{ ...s.logs[0], minutes: 20, edited: at(12) }] },
      pay([quiz({ parts, subtopics: ['050-09-01'], minutes: 31 })], 13),
    );
    expect(s.logs[0]).toMatchObject({ questions: 11, correct: 8, minutes: 20, parts });
  });

  it('leaves a result alone that you deleted', () => {
    let s = take(state(), pay([quiz()]));
    s = { ...s, logs: [], deletedLogs: ['atplq-t1'] };
    s = take(s, pay([quiz({ skipped: 3 })], 13));
    expect(s.logs).toHaveLength(0);
  });
});

describe('a quiz you already entered by hand', () => {
  const D = '2027-01-05';
  const at = (h: number) => new Date(`${D}T${String(h).padStart(2, '0')}:00:00`).toISOString();
  const own = (extra: Partial<ResultLog> = {}): ResultLog => ({
    id: 'm1',
    date: D,
    at: at(10),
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
  const state = (logs: ResultLog[], mode: 'review' | 'unseen' = 'unseen'): PlannerState => ({
    ...defaultState(),
    logs,
    lastSync: { atplq: at(7) },
    historyFrom: { atplq: at(7) },
    plans: {
      [D]: {
        date: D,
        phase: 'course',
        dayType: 'study',
        minutesAvailable: 120,
        notes: [],
        createdAt: '',
        tasks: [
          { id: 'u1', bank: 'atplq', subject: '050', mode, topics: ['050-09'], questions: 40, minutes: 40, reason: '', steps: [] },
          { id: 'u2', bank: 'atplq', subject: '050', mode: 'wrong', topics: ['050-09'], questions: 20, minutes: 20, reason: '', steps: [] },
        ],
      },
    },
  });
  const quiz = (id: string, h: number, questions: number, correct: number, extra = {}) => ({
    id,
    at: at(h),
    subject: '050' as const,
    questions,
    correct,
    topics: ['050-09'],
    ...extra,
  });
  const run = (s: PlannerState, attempts: SyncPayload['attempts']) => {
    const p = proposeSync(s, [{ schema: SYNC_SCHEMA, source: 'atplq', capturedAt: at(12), attempts }], D)!;
    return { p, next: acceptSync(s, p, acceptAll(p)) };
  };

  it('a test in a set under "Want to keep going?" counts as that set, which is then done', () => {
    const base = state([
      own({ id: 'old', date: '2027-01-02', subject: '081', topics: ['081-01'], pct: 40, taskId: undefined }),
      own(),
      own({ id: 'm2', mode: 'wrong', taskId: 'u2', questions: 20 }),
    ]);
    const plan = base.plans[D].tasks;
    const id = extraSets(base, D, plan, [], []).find((x) => x.task.topics.includes('081-01'))!.task.id;
    const test = quiz('x', 11, 20, 13, { subject: '081', topics: ['081-01'] });
    const { p, next } = run(base, [test]);
    expect(p.rows[0].taskId).toBe(id);
    const done = doneExtras(next.logs, D);
    expect(done.map((t) => t.id)).toEqual([id]);
    expect(extraSets(next, D, plan, done, []).flatMap((x) => x.task.topics)).not.toContain('081-01');
    // a test read before the planner knew these sets closes it too, even with a score worth a redo
    const loose = { ...next, logs: next.logs.map((l) => (l.taskId === id ? { ...l, taskId: undefined } : l)) };
    expect(extraSets(loose, D, plan, [], []).flatMap((x) => x.task.topics)).not.toContain('081-01');
    // a topic that was not suggested stays extra practice
    expect(run(base, [quiz('y', 11, 20, 13, { subject: '010', topics: ['010-05'] })]).p.rows[0].taskId).toBeUndefined();
  });

  it('takes its place: counted once, for the same set, which stays done', () => {
    const { p, next } = run(state([own()]), [quiz('a', 9, 29, 23, { skipped: 1 })]);
    expect(p.rows[0].same).toMatchObject({ id: 'm1', questions: 30 });
    expect(p.rows[0].taskId).toBeUndefined();
    expect(next.logs).toHaveLength(1);
    expect(next.logs[0]).toMatchObject({ id: 'atplq-a', questions: 29, correct: 23, taskId: 'u1', mode: 'unseen', minutes: 34 });
    expect(next.deletedLogs).toContain('m1');
    expect(doneOn(next.logs, D, next.plans[D].tasks[0])).toBe(true);
  });

  it('only the quiz that fits: another one that day still counts on top', () => {
    const { p, next } = run(state([own()]), [quiz('a', 9, 30, 15), quiz('b', 10, 30, 24)]);
    expect(p.rows.map((r) => !!r.same)).toEqual([false, true]);
    expect(p.rows[0].taskId).toBe('u2');
    expect(next.logs.map((l) => l.id).sort()).toEqual(['atplq-a', 'atplq-b']);
  });

  it('one entry for a review done as two tests is both of them', () => {
    const { next } = run(state([own({ mode: 'review', questions: 40 })], 'review'), [quiz('a', 8, 10, 7), quiz('b', 9, 30, 25)]);
    expect(next.logs.map((l) => [l.id, l.taskId, l.minutes])).toEqual([
      ['atplq-a', 'u1', 9],
      ['atplq-b', 'u1', 26],
    ]);
  });

  it('leaves other days, topics and exams alone, and keeps your entry when you say it was another quiz', () => {
    expect(run(state([own({ date: '2027-01-04' })]), [quiz('a', 9, 30, 24)]).p.rows[0].same).toBeUndefined();
    expect(run(state([own({ topics: ['050-02'] })]), [quiz('a', 9, 30, 24)]).p.rows[0].same).toBeUndefined();
    expect(run(state([own()]), [quiz('a', 9, 30, 24, { kind: 'exam' })]).p.rows[0].same).toBeUndefined();
    const s = state([own()]);
    const { p } = run(s, [quiz('a', 9, 30, 24)]);
    const both = acceptSync(s, p, { ...acceptAll(p), rows: { [p.rows[0].key]: { taskId: null } } });
    expect(both.logs.map((l) => l.id)).toEqual(['m1', 'atplq-a']);
  });
});
