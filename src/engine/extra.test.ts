import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { PlannerState, ResultLog, Task } from '../domain/types';
import { doneExtras, extraSets } from './extra';

const log = (topic: string, pct: number, questions = 40, extra: Partial<ResultLog> = {}): ResultLog => ({
  id: topic + pct + (extra.taskId ?? ''),
  date: '2027-01-04',
  bank: 'atplq',
  subject: topic.slice(0, 3) as ResultLog['subject'],
  topics: [topic],
  mode: 'unseen',
  questions,
  pct,
  source: 'manual',
  ...extra,
});
const task = (topic: string, extra: Partial<Task> = {}): Task => ({
  id: 't-' + topic,
  bank: 'atplq',
  subject: topic.slice(0, 3) as Task['subject'],
  mode: 'unseen',
  topics: [topic],
  questions: 30,
  minutes: 30,
  reason: '',
  steps: ['open'],
  ...extra,
});
const day = '2027-01-05';
const state = (logs: ResultLog[]): PlannerState => ({ ...defaultState(), logs });

describe('extra sets once the day is done', () => {
  it('suggests nothing without results or a next day', () => {
    expect(extraSets(state([]), day, [], [], [])).toEqual([]);
  });

  it('ranks the ideas, one set per topic, cuts big sets and keeps ids stable', () => {
    const s = state([log('050-09', 40), log('081-01', 45), log('010-07', 55)]);
    const sets = extraSets(s, day, [], [], [task('062-02')]);
    expect(sets.length).toBe(3);
    const topics = sets.flatMap((x) => x.task.topics);
    expect(new Set(topics).size).toBe(topics.length);
    expect(sets.every((x) => x.task.id.startsWith(`extra-${day}-`) && x.task.steps.length > 0 && x.why)).toBe(true);
    expect(sets.some((x) => x.task.mode === 'wrong' || x.task.mode === 'review')).toBe(true);
    const big = extraSets(state([]), day, [], [], [task('062-02', { questions: 75, minutes: 100 })]);
    expect(big[0].task).toMatchObject({ topics: ['062-02'], questions: 30, minutes: 40 });
    expect(big[0].why).toMatch(/Tomorrow/);
    expect(extraSets(s, day, [], [], [task('062-02')]).map((x) => x.task.id)).toEqual(sets.map((x) => x.task.id));
  });

  it("puts today's misses first while they are fresh", () => {
    const s = state([log('021-12', 60, 30, { date: day }), log('021-13', 90, 30, { date: day }), log('050-09', 40)]);
    const sets = extraSets(s, day, [task('021-12'), task('021-13')], [], [task('062-02')]);
    expect(sets[0].task).toMatchObject({ mode: 'wrong', topics: ['021-12'], questions: 12 });
    expect(sets[0].why).toMatch(/60\s% here today: redo the 12/);
    expect(sets.flatMap((x) => x.task.topics)).not.toContain('021-13');
    // only the weakest result of the day, as one set over its topics
    const two = state([log('021-12', 60, 30, { date: day, topics: ['021-12', '021-13'] }), log('021-08', 70, 30, { date: day })]);
    const misses = extraSets(two, day, [], [], []).filter((x) => /today/.test(x.why));
    expect(misses.map((x) => x.task.topics)).toEqual([['021-12', '021-13']]);
  });

  it('lifts subjects with an exam close and keeps at most two sets per subject', () => {
    const logs = [log('050-01', 50), log('050-02', 52), log('050-03', 54), log('081-01', 50)];
    const exam = {
      id: 'p',
      kind: 'pt' as const,
      name: 'PT 2',
      date: '2027-01-10',
      endDate: '2027-01-10',
      subjects: ['081' as const],
      prepDays: 3,
    };
    const s = { ...state(logs), exams: [exam] };
    const sets = extraSets(s, day, [], [], []);
    expect(sets[0].task.subject).toBe('081');
    expect(sets[0].why).toMatch(/PT 2 is in 5 days/);
    // said once, not under every set
    expect(sets.filter((x) => /PT 2 is in/.test(x.why))).toHaveLength(1);
    expect(sets.filter((x) => x.task.subject === '050').length).toBeLessThanOrEqual(2);
  });

  it('gives short sets late in the evening', () => {
    const s = state([log('050-09', 40, 80)]);
    expect(extraSets(s, day, [], [], [task('062-02')], 3, 22).every((x) => x.task.questions <= 15)).toBe(true);
  });

  it('leaves out topics done today and skips a mock as the next set', () => {
    const s = state([log('050-09', 40), log('081-01', 45)]);
    const sets = extraSets(s, day, [task('050-09')], [], [task('062-02', { mode: 'mock' })]);
    expect(sets.flatMap((x) => x.task.topics)).not.toContain('050-09');
    expect(sets.flatMap((x) => x.task.topics)).not.toContain('062-02');
  });

  it('rebuilds the extra sets done that day from their results', () => {
    const logs = [
      log('050-09', 70, 20, { date: day, taskId: `extra-${day}-atplq-050-review-050-09` }),
      log('081-01', 60, 20, { date: day, taskId: 't1' }),
    ];
    const done = doneExtras(logs, day);
    expect(done.map((t) => [t.id, t.topics[0], t.questions])).toEqual([[`extra-${day}-atplq-050-review-050-09`, '050-09', 20]]);
    expect(extraSets(state(logs), day, [], done, []).flatMap((x) => x.task.topics)).not.toContain('050-09');
  });

  it("offers tomorrow's set even in a topic done today, and more new questions when nothing else is left", () => {
    const s = state([log('021-13', 85)]);
    const today = [task('021-13'), task('021-12')];
    expect(extraSets(s, day, today, [], [task('021-13')]).map((x) => x.task.topics)).toEqual([['021-13']]);
    const more = extraSets(s, day, today, [], []);
    expect(more.map((x) => [x.task.mode, x.task.topics[0], x.task.questions])).toEqual([['unseen', '021-12', 20]]);
    expect(more[0].why).toMatch(/More new questions/);
  });

  it('shows an extra set done as two tests once', () => {
    const id = `extra-${day}-atplq-050-review-050-09`;
    const two = [
      log('050-09', 60, 8, { date: day, taskId: id, minutes: 9 }),
      log('050-09', 80, 12, { date: day, taskId: id, minutes: 11 }),
    ];
    expect(doneExtras(two, day)).toMatchObject([{ id, questions: 20, minutes: 20 }]);
  });

  it('drops a set you did without a result of its own, but not for a result of the plan', () => {
    const weak = log('050-09', 40);
    const has = (logs: ResultLog[], today: Task[] = []) =>
      extraSets(state([weak, ...logs]), day, today, [], []).flatMap((x) => x.task.topics);
    expect(has([])).toContain('050-09');
    expect(has([log('050-09', 80, 20, { date: day })])).not.toContain('050-09');
    // a few answers, another bank or another topic do not close it
    expect(has([log('050-09', 80, 3, { date: day })])).toContain('050-09');
    expect(has([log('050-09', 80, 20, { date: day, bank: 'freetas' })])).toContain('050-09');
    expect(has([log('050-08', 80, 20, { date: day })])).toContain('050-09');
  });

  it("closes the redo of today's misses with a second result, not with the one it is about", () => {
    const first = log('021-12', 60, 30, { date: day, taskId: 't-021-12' });
    const redo = (logs: ResultLog[]) =>
      extraSets(state(logs), day, [task('021-12')], [], []).some((x) => x.task.mode === 'wrong' && x.task.topics.includes('021-12'));
    expect(redo([first])).toBe(true);
    expect(redo([first, log('021-12', 70, 12, { date: day })])).toBe(false);
  });
});
