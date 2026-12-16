import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import { exportState, importState } from './jsonBackup';
import { applySync } from './extensionBridge';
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
