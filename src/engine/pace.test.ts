import { describe, expect, it } from 'vitest';
import { addDays } from '../domain/dates';
import { defaultState } from '../domain/defaults';
import { SUBJECT, examMinutesPerQuestion } from '../domain/syllabus';
import type { Mode, PlannerState, ResultLog, ResultPart, SubjectCode } from '../domain/types';
import { learnedPace } from './habits';
import { paceBasis, paceExtremes, paceFor } from './pace';
import { minutesFor, planDay } from './planner';

const DAY = '2027-02-01';
let n = 0;
/** A timed set at a pace (1 = exam time per question). */
const timed = (topic: string, pace: number, p: Partial<ResultLog> = {}): ResultLog => {
  const subject = topic.slice(0, 3) as SubjectCode;
  const questions = p.questions ?? 20;
  return {
    id: `l${++n}`,
    date: DAY,
    bank: 'atplq',
    subject,
    topics: [topic.slice(0, 6)],
    subtopics: topic.length > 6 ? [topic] : undefined,
    mode: 'unseen',
    pct: 80,
    source: 'extension',
    ...p,
    questions,
    minutes: questions * examMinutesPerQuestion(subject) * pace,
  };
};
const times = (k: number, f: (i: number) => ResultLog) => Array.from({ length: k }, (_, i) => f(i));
const state = (logs: ResultLog[]): PlannerState => ({ ...defaultState(), logs });
const pace = (s: PlannerState, topic: string, mode: Mode = 'unseen') =>
  paceFor(s, {
    subject: topic.slice(0, 3) as SubjectCode,
    bank: 'atplq',
    topics: [topic.slice(0, 6)],
    subtopics: topic.length > 6 ? [topic] : undefined,
    mode,
  })!;

describe('pace per topic, subtopic and kind of set', () => {
  it('tells a slow topic from a quick one in the same subject', () => {
    const s = state([...times(8, () => timed('050-01', 0.7)), ...times(8, () => timed('050-09', 1.4))]);
    expect(pace(s, '050-01')).toBeGreaterThan(0.65);
    expect(pace(s, '050-01')).toBeLessThan(0.8);
    expect(pace(s, '050-09')).toBeGreaterThan(1.25);
    expect(pace(s, '050-09')).toBeLessThan(1.45);
    // a topic without a time of its own keeps the pace of the subject
    expect(paceFor(s, { subject: '050', bank: 'atplq', topics: ['050-03'] })).toBeCloseTo(learnedPace(s, '050', 'atplq')!);
    expect(paceExtremes(s).map((x) => [x.id, x.by > 1])).toEqual(
      expect.arrayContaining([
        ['050-01', false],
        ['050-09', true],
      ]),
    );
  });

  it('goes down to subtopics, also from one test over several', () => {
    const [a, b] = ['050-01-01', '050-01-02'];
    const mixed = (x: number, y: number) => {
      const parts: ResultPart[] = [
        { id: a, questions: x, correct: x },
        { id: b, questions: y, correct: y },
      ];
      return timed('050-01', (x * 0.8 + y * 1.6) / (x + y), { questions: x + y, subtopics: [a, b], parts });
    };
    const s = state([...times(8, () => mixed(18, 2)), ...times(8, () => mixed(2, 18))]);
    expect(pace(s, b) / pace(s, a)).toBeGreaterThan(1.4);
  });

  it('learns that redoing wrong answers is quicker than new questions', () => {
    const s = state([
      ...times(10, (i) => timed(`050-0${1 + (i % 5)}`, 1.2)),
      ...times(10, (i) => timed(`050-0${1 + (i % 5)}`, 0.7, { mode: 'wrong' })),
    ]);
    expect(pace(s, '050-02', 'wrong')).toBeLessThan(pace(s, '050-02') * 0.8);
  });

  it('changes little after one set, and follows the newer sets', () => {
    const even = times(8, () => timed('050-01', 1));
    const one = state([...even, timed('050-09', 3)]);
    expect(pace(one, '050-09')).toBeLessThan(1.8);
    const old = times(6, (i) => timed('050-09', 1.8, { date: addDays(DAY, -150 + i) }));
    const quicker = state([...old, ...even, ...times(6, () => timed('050-09', 1))]);
    const slower = state([...old.map((l) => ({ ...l, date: DAY })), ...even, ...times(6, () => timed('050-09', 1))]);
    expect(pace(quicker, '050-09')).toBeLessThan(pace(slower, '050-09'));
  });

  it('is closer to the real time than the subject alone', () => {
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const topics = SUBJECT['050'].topics.map((t) => t.id);
    const real = new Map(topics.map((t) => [t, 0.6 + rnd() * 0.9]));
    const logs = times(60, (i) => {
      const t = topics[Math.floor(rnd() * topics.length)];
      return timed(t, real.get(t)! * (0.85 + rnd() * 0.3), { date: addDays(DAY, i - 60) });
    });
    const s = state(logs);
    const off = (f: (t: string) => number) => topics.reduce((a, t) => a + Math.abs(f(t) / real.get(t)! - 1), 0) / topics.length;
    expect(off((t) => pace(s, t))).toBeLessThan(off(() => learnedPace(s, '050', 'atplq')!) * 0.5);
  });

  it('says what the time rests on', () => {
    const s = state([...times(3, () => timed('050-01-01', 1)), timed('050-02', 1, { questions: 10 })]);
    const on = (topics: string[], subtopics?: string[]) => paceBasis(s, { subject: '050', topics, subtopics });
    expect(on(['050-01'], ['050-01-01'])).toEqual({ level: 'subtopic', questions: 60 });
    expect(on(['050-01'], ['050-01-02'])).toEqual({ level: 'topic', questions: 60 });
    expect(on(['050-02'])).toEqual({ level: 'subject', questions: 70 });
    expect(paceBasis(s, { subject: '081' })).toBeNull();
  });
});

describe('sets sized by your pace', () => {
  const plan = (slow: number) => {
    const s = state([]);
    s.settings.planStart = '2027-01-01';
    s.settings.courseEnd = '2027-04-30';
    s.subjectStatus = { '050': 'finished' };
    s.settings.dayMinutes = { [DAY]: 60 };
    s.logs = SUBJECT['050'].topics.flatMap((t) => times(3, () => timed(t.id, slow, { date: '2027-01-20', questions: 10 })));
    return { s, p: planDay(DAY, s) };
  };
  it('plans fewer questions where you take longer, in the same time', () => {
    const [quick, slow] = [plan(0.7), plan(1.6)];
    const q = (x: typeof quick) => x.p.tasks.reduce((a, t) => a + t.questions, 0);
    expect(q(slow)).toBeLessThan(q(quick));
    for (const { s, p } of [quick, slow]) for (const t of p.tasks) expect(t.minutes).toBe(minutesFor(s, t));
  });
});
