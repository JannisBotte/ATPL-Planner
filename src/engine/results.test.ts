import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { ResultLog } from '../domain/types';
import { mergeStates } from '../sync/merge';
import { dropResults, restoreResults, saveResult } from './results';

const log = (id: string, extra: Partial<ResultLog> = {}): ResultLog => ({
  id,
  date: '2027-01-05',
  bank: 'atplq',
  subject: '050',
  topics: ['050-09'],
  mode: 'unseen',
  questions: 30,
  pct: 80,
  source: 'manual',
  ...extra,
});
const state = (logs: ResultLog[]) => ({ ...defaultState(), logs });

describe('saving and taking back results', () => {
  it('a result that replaces another stays the only one after a sync', () => {
    const phone = state([log('atplq-t1', { taskId: 'u1', questions: 8, source: 'extension' })]);
    const laptop = { ...phone, ...saveResult(phone, log('l1', { taskId: 'u1' })) };
    expect(laptop.logs.map((l) => l.id)).toEqual(['l1']);
    expect(mergeStates(laptop, phone).logs.map((l) => l.id)).toEqual(['l1']);
    // results of no set, or of another day, replace nothing
    expect(saveResult(phone, log('l2')).logs).toHaveLength(2);
    expect(saveResult(phone, log('l3', { taskId: 'u1', date: '2027-01-06' })).logs).toHaveLength(2);
  });

  it('a deleted result that is brought back also survives a sync', () => {
    const before = state([log('atplq-t1'), log('l2')]);
    const deleted = { ...before, ...dropResults(before, ['atplq-t1']) };
    const again = { ...deleted, ...restoreResults(deleted, [before.logs[0]]) };
    expect(again.logs.map((l) => l.id)).toEqual(['l2', 'atplq-t1~1']);
    const synced = mergeStates(again, deleted);
    expect(synced.logs.map((l) => l.id).sort()).toEqual(['atplq-t1~1', 'l2']);
    // a second round does not pile up endings
    const twice = { ...synced, ...dropResults(synced, ['atplq-t1~1']) };
    expect(restoreResults(twice, [{ ...before.logs[0], id: 'atplq-t1~1' }]).logs.map((l) => l.id)).toContain('atplq-t1~2');
  });
});
