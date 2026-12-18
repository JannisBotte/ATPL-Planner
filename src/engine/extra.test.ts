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

  it("puts tomorrow's first set first, then wrong answers and weak topics, one per topic", () => {
    const s = state([log('050-09', 40), log('081-01', 45), log('010-07', 55)]);
    const sets = extraSets(s, day, [], [], [task('062-02')]);
    expect(sets[0].task.topics).toEqual(['062-02']);
    expect(sets[0].why).toMatch(/Tomorrow/);
    expect(extraSets(s, day, [], [], [task('062-02', { questions: 75, minutes: 100 })])[0].task).toMatchObject({
      questions: 30,
      minutes: 40,
    });
    expect(sets.length).toBe(3);
    const topics = sets.flatMap((x) => x.task.topics);
    expect(new Set(topics).size).toBe(topics.length);
    expect(sets.every((x) => x.task.id.startsWith(`extra-${day}-`) && x.task.steps.length > 0)).toBe(true);
    expect(sets.slice(1).some((x) => x.task.mode === 'wrong' || x.task.mode === 'review')).toBe(true);
    // the same state gives the same ids
    expect(extraSets(s, day, [], [], [task('062-02')]).map((x) => x.task.id)).toEqual(sets.map((x) => x.task.id));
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
});
