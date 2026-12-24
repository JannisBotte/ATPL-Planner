import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { PlannerState, ResultLog } from '../domain/types';
import { doneExtras } from './extra';
import { practiseMax, practiseOf, practisePick, practiseSet } from './practise';

const day = '2027-01-05';
const log = (extra: Partial<ResultLog>): ResultLog => ({
  id: 'l1',
  date: '2027-01-04',
  bank: 'atplq',
  subject: '050',
  topics: ['050-02'],
  mode: 'unseen',
  questions: 40,
  pct: 50,
  source: 'manual',
  ...extra,
});
const state = (logs: ResultLog[] = [], extra: Partial<PlannerState> = {}): PlannerState => ({ ...defaultState(), logs, ...extra });

describe('a set in a topic you picked', () => {
  it('knows nothing of an unknown topic', () => {
    expect(practisePick(state(), day, '')).toBeUndefined();
    expect(practisePick(state(), day, '050-77')).toBeUndefined();
    expect(practisePick(state(), day, '050-02-77')).toBeUndefined();
  });

  it('starts with new questions, and with the wrong ones once there are many', () => {
    const fresh = practisePick(state(), day, '050-02')!;
    expect(fresh).toMatchObject({ kind: 'unseen', seen: 0, wrong: 0, score: null });
    expect(fresh.left).toBe(fresh.total);
    const after = practisePick(state([log({})]), day, '050-02')!;
    expect(after).toMatchObject({ kind: 'wrong', wrong: 20, seen: 40 });
    expect(practisePick(state([log({ pct: 90 })]), day, '050-02')!.kind).toBe('unseen');
  });

  it('is never bigger than what is left, and says what to click', () => {
    const s = state([log({})]);
    const p = practisePick(s, day, '050-02')!;
    const wrong = practiseSet(s, day, p, 'wrong', 60);
    expect(wrong).toMatchObject({ mode: 'wrong', questions: 20, topics: ['050-02'], subject: '050', bank: 'atplq' });
    expect(wrong.minutes).toBeGreaterThan(0);
    expect(wrong.steps.join(' ')).toMatch(/Incorrectly answered/);
    expect(practiseSet(s, day, p, 'unseen', 30).questions).toBe(30);
    expect(practiseMax(p, 'mixed')).toBe(p.total);
  });

  it('can be one subtopic', () => {
    const s = state();
    const p = practisePick(s, day, '050-02-01')!;
    expect(p.total).toBeLessThan(practisePick(s, day, '050-02')!.total);
    expect(practiseSet(s, day, p, 'unseen', 10)).toMatchObject({ topics: ['050-02'], subtopics: ['050-02-01'] });
  });

  it('names the subtopics you have had when the topic is only half taught', () => {
    const s = state();
    s.subjectStatus = { '050': 'inClass' };
    s.settings = { ...s.settings, taughtTopics: { '050-02-01': '2027-01-02' }, notTaught: { '050-02-02': '2027-01-02' } };
    const set = practiseSet(s, day, practisePick(s, day, '050-02')!, 'unseen', 10);
    expect(set.subtopics).toContain('050-02-01');
    expect(set.subtopics).not.toContain('050-02-02');
  });

  it('counts as an extra set, and a second one that day gets its own id', () => {
    const s = state();
    const p = practisePick(s, day, '050-02')!;
    const first = practiseSet(s, day, p, 'unseen', 20);
    expect(practiseOf(first.id)).toEqual({ topic: '050-02', kind: 'unseen', bank: 'atplq' });
    const done = state([log({ date: day, taskId: first.id })]);
    expect(doneExtras(done.logs, day).map((t) => t.id)).toEqual([first.id]);
    const second = practiseSet(done, day, p, 'unseen', 20);
    expect(second.id).not.toBe(first.id);
    expect(practiseOf(second.id)?.topic).toBe('050-02');
    expect(practiseOf('extra-2027-01-05-atplq-050-unseen-050-02')).toBeUndefined();
  });
});
