import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { ResultLog } from '../domain/types';
import { buildModel } from './model';

const log = (id: string, topics: string[], questions: number, date: string): ResultLog => ({
  id,
  date,
  bank: 'atplq',
  subject: '050',
  topics,
  mode: 'unseen',
  questions,
  pct: 80,
  source: 'manual',
});

describe('new questions of a set on more than one topic', () => {
  it('count where the topics still have some, as the bank draws them', () => {
    const s = defaultState();
    const size = buildModel(s, null).topics['050-01'].total;
    // all but 4 of the first topic are seen; the second has not been started
    s.logs = [log('a', ['050-01'], size - 4, '2026-12-01')];
    const before = buildModel(s, null).topics;
    s.logs = [...s.logs, log('b', ['050-01', '050-02'], 20, '2026-12-02')];
    const after = buildModel(s, null).topics;
    const got = (id: string) => after[id].seen - before[id].seen;
    // none is lost in the topic that is nearly finished, and most went to the other one
    expect(got('050-01') + got('050-02')).toBeCloseTo(20, 5);
    expect(got('050-01')).toBeLessThan(4);
    expect(got('050-02')).toBeGreaterThan(16);
  });
});
