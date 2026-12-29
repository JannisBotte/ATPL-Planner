import { describe, expect, it } from 'vitest';
import { addDays } from '../domain/dates';
import { defaultState } from '../domain/defaults';
import type { DayPlan, PlannerState, ResultLog, Task } from '../domain/types';
import { debrief, debriefDay, debriefFacts, sameNumbers } from './debrief';
import { plannedSets } from './openSets';

let n = 0;
const log = (date: string, topic: string, pct: number, questions = 20, extra: Partial<ResultLog> = {}): ResultLog => ({
  id: `l${n++}`,
  date,
  bank: 'atplq',
  subject: topic.slice(0, 3) as ResultLog['subject'],
  topics: [topic],
  mode: 'unseen',
  questions,
  pct,
  source: 'manual',
  ...extra,
});
const task = (id: string, topic: string) =>
  ({ id, subject: topic.slice(0, 3), topics: [topic], questions: 20, mode: 'unseen', bank: 'atplq' }) as Task;
const plan = (date: string, tasks: Task[]) => ({ date, tasks, notes: [], phase: 'course', minutesAvailable: 90 }) as unknown as DayPlan;

describe('sets left open', () => {
  // Wednesday: MET done, PERF not; Thursday is today
  const wed = '2027-01-06';
  const thu = '2027-01-07';
  const base = (): PlannerState => ({
    ...defaultState(),
    plans: { [wed]: plan(wed, [task('a', '050-01'), task('b', '032-01')]) },
    logs: [log(wed, '050-01', 80, 20, { taskId: 'a' })],
  });

  it('names a set of a past day that was not done', () => {
    const r = plannedSets(base(), wed, thu, thu);
    expect(r).toMatchObject({ planned: 2, done: 1 });
    expect(r.open).toMatchObject([{ date: wed, task: { id: 'b' }, today: false }]);
  });

  it('counts it as done once its topics were practised later', () => {
    const s = base();
    s.logs = [...s.logs, log(thu, '032-01', 70)];
    expect(plannedSets(s, wed, thu, thu)).toMatchObject({ planned: 2, done: 2, open: [] });
    // other topics, or a handful of questions, do not make up for it
    s.logs = [...base().logs, log(thu, '032-02', 70), log(thu, '032-01', 70, 3)];
    expect(plannedSets(s, wed, thu, thu).done).toBe(1);
  });

  it('says when its topics are in an open set of today, and leaves today’s own sets out', () => {
    const s = base();
    s.plans[thu] = plan(thu, [task('c', '032-01'), task('d', '010-01')]);
    const r = plannedSets(s, wed, thu, thu);
    expect(r).toMatchObject({ planned: 4, done: 1 });
    expect(r.open.map((o) => [o.task.id, o.today])).toEqual([['b', true]]);
  });

  it('does not count a set whose topics you say you have not had yet', () => {
    const s = base();
    s.settings = { ...s.settings, notTaught: { '032-01': thu } };
    s.subjectStatus = { ...s.subjectStatus, '032': 'inClass' };
    expect(plannedSets(s, wed, thu, thu)).toMatchObject({ planned: 1, done: 1, open: [] });
  });
});

describe('debrief', () => {
  const day = '2027-02-02';
  const days = (from: number, to: number, topic: string, pct: number, q = 20) =>
    Array.from({ length: to - from }, (_, i) => log(addDays(day, -from - i), topic, pct, q));

  it('waits for enough results', () => {
    expect(debrief({ ...defaultState(), logs: days(0, 3, '050-01', 80) }, day)).toBeNull();
  });

  it('names what is solid, what is low and how much you do', () => {
    const s: PlannerState = {
      ...defaultState(),
      logs: [...days(0, 6, '050-01', 90, 30), ...days(0, 6, '032-01', 60, 20), ...days(16, 22, '050-01', 80, 30)],
    };
    const d = debrief(s, day)!;
    expect(d.good).toBe('MET (90\u00a0%) is solid. MET is up 10 % on the weeks before.');
    expect(d.work).toMatch(/^PERF is your lowest at 60 %\./);
    expect(d.pace).toBe('About 50 questions on a study day, 67 % more than in the two weeks before.');
  });

  it('stays the same until the next one, whatever comes after its day', () => {
    const s: PlannerState = { ...defaultState(), logs: days(0, 6, '050-01', 90, 30) };
    const later = { ...s, logs: [...s.logs, log(addDays(day, 1), '032-01', 20, 100)] };
    expect(debrief(later, day)).toEqual(debrief(s, day));
  });

  it('is new on Sunday and on Wednesday', () => {
    // 2027-01-03 is a Sunday
    expect(['03', '04', '05', '06', '09', '10'].map((d) => debriefDay(`2027-01-${d}`))).toEqual([
      '2027-01-02',
      '2027-01-02',
      '2027-01-02',
      '2027-01-05',
      '2027-01-05',
      '2027-01-09',
    ]);
  });

  it('takes a text only with our own numbers', () => {
    const facts = debriefFacts({
      good: 'MET (90\u00a0%) is solid.',
      work: 'Start with PERF 032-01 (61\u00a0%).',
      pace: 'About 1,250 questions.',
    });
    expect(sameNumbers('MET is solid at 90%. Work on PERF 032-01, now 61 %.', facts)).toBe(true);
    expect(sameNumbers('MET is at 92 %.', facts)).toBe(false);
    expect(sameNumbers('You did 1,250 questions in 14 days.', facts)).toBe(true);
  });
});
