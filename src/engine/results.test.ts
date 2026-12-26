import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { ResultLog } from '../domain/types';
import { mergeStates } from '../sync/merge';
import { dropResults, restoreResults, saveEntered, saveResult } from './results';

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
  it('a changed result leaves the other results of its set alone', () => {
    const s = state([
      log('atplq-t1', { taskId: 'r1', source: 'extension', pct: 60 }),
      log('atplq-t2', { taskId: 'r1', source: 'extension', questions: 12, pct: 90 }),
    ]);
    const set = { taskId: 'r1', date: '2027-01-05' };
    const after = saveEntered(s, [log('new', { taskId: 'r1', pct: 70 })], { replaceId: 'atplq-t1', replaceTask: set });
    expect(after.logs.map((l) => [l.id, l.pct, l.source])).toEqual([
      ['atplq-t2', 90, 'extension'],
      ['atplq-t1', 70, 'extension'],
    ]);
    expect(after.deletedLogs).toEqual([]);
    // with the time of the change, for the sync
    const timed = saveEntered(s, [log('new', { taskId: 'r1' })], { replaceId: 'atplq-t1', now: '2027-01-06T08:00:00Z' });
    expect(timed.logs.map((l) => l.edited)).toEqual([undefined, '2027-01-06T08:00:00Z']);
    // the same for one round of a long set, which stays a round
    const rounds = state([log('a', { taskId: 'r1', round: true }), log('b', { taskId: 'r1', round: true })]);
    const one = saveEntered(rounds, [log('new', { taskId: 'r1', pct: 55 })], { replaceId: 'b', replaceTask: set });
    expect(one.logs.map((l) => [l.id, l.pct, l.round])).toEqual([
      ['a', 80, true],
      ['b', 55, true],
    ]);
  });

  it('a new result for a whole set takes the place of its earlier ones', () => {
    const s = state([log('a', { taskId: 'r1' }), log('b', { taskId: 'r1' }), log('c', { taskId: 'r2' })]);
    const after = saveEntered(s, [log('new', { taskId: 'r1' })], { replaceTask: { taskId: 'r1', date: '2027-01-05' } });
    expect(after.logs.map((l) => l.id)).toEqual(['c', 'new']);
    expect(after.deletedLogs).toEqual(['a', 'b']);
  });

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
