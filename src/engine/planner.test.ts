import { describe, expect, it } from 'vitest';
import { addDays } from '../domain/dates';
import { REVIEW_PRESETS, defaultState, reviewConfig, validIntervals } from '../domain/defaults';
import { examTime, SUBJECT, SUBJECTS } from '../domain/syllabus';
import type { DayPlan, Mode, PlannerState, ResultLog, SubjectCode, Task } from '../domain/types';
import { buildModel, subjectTotalOf, topicTotalOf } from './model';
import {
  lbaEntries,
  lbaPeriods,
  lbaSittings,
  writtenSubjects,
  ptBlocks,
  blockScores,
  withScores,
  examBoost,
  timeline,
  blockDone,
  hadSoFar,
  lessonAskId,
  lessonsToSet,
  likelyTopics,
  openedByLesson,
  withHad,
  classMinutes,
  dayTypeOf,
  estimatedTopics,
  examSubjects,
  minutesAvailable,
  nextExamFor,
  phaseOf,
  progressTests,
  usualMinutes,
} from './phases';
import {
  DEBRIEF_DAYS,
  LBA_HEAVY,
  SMALL_SET,
  availableTopics,
  catchUpFor,
  focusPT,
  isCatchUpNote,
  isPtNote,
  forecast,
  lbaWeight,
  minutesPerQuestion,
  planDay,
  refreshPlan,
  suggestedFocus,
} from './planner';
import { ptPool, ptWindow } from './ptPool';
import { ptForecast, ptStart, ptStatus, PT_STATUS_AHEAD, weakTopics } from './insights';
import { FREETAS_PT_POOLS } from '../domain/freetasPts';
import { FREETAS_LIST } from '../import/freetasList';
import { topicById } from '../domain/syllabus';
import { nextDue, reviewForecast, stepOf } from './review';
import { stepsFor } from './clickpath';
import { finalCheckSize, untoldSubjects, PREP_MOST, TIMED_QUESTIONS } from './planner';
import { lbaWindow } from './phases';
import { lessonPreview } from './preview';
import { OVERVIEWS } from '../domain/overviews';
import { atplqCountriesOf } from '../domain/defaults';

const D0 = '2027-01-04'; // a Monday

function fixture(over: (s: PlannerState) => void = () => {}): PlannerState {
  const s = defaultState();
  s.settings.planStart = D0;
  s.settings.courseEnd = '2027-04-30';
  s.subjectStatus = { '050': 'finished', '061': 'finished', '081': 'finished', '010': 'inClass' };
  s.exams = [
    { id: 'pt5', kind: 'pt', name: 'PT5', date: '2027-01-25', endDate: '2027-01-26', subjects: ['050', '010'], prepDays: 5 },
    { id: 'l1', kind: 'lba', name: 'LBA day 1', date: '2027-06-07', endDate: '2027-06-07', subjects: ['010', '050', '081', '061', '090'] },
    { id: 'l2', kind: 'lba', name: 'LBA day 2', date: '2027-06-08', endDate: '2027-06-08', subjects: ['021', '022', '031', '032', '033'] },
    { id: 'l3', kind: 'lba', name: 'LBA day 3', date: '2027-06-09', endDate: '2027-06-09', subjects: ['040', '062', '070'] },
  ].map((e) => ({ prepDays: 0, ...e })) as PlannerState['exams'];
  s.timetable = [
    { id: 'c1', date: D0, kind: 'class', subject: '010', topics: ['010-07'], title: 'Air Law 8' },
    // a later lesson whose topics are not set: the Air Law block for PT5 is still running
    { id: 'c2', date: addDays(D0, 14), kind: 'class', subject: '010', title: 'Air Law 9' },
  ];
  over(s);
  return s;
}

const log = (p: Partial<ResultLog>): ResultLog => ({
  id: Math.random().toString(36),
  date: D0,
  bank: 'atplq',
  subject: '050',
  topics: ['050-09'],
  mode: 'unseen',
  questions: 20,
  source: 'manual',
  ...p,
});

describe('phases and capacity', () => {
  it('finds course, PT prep, PT, mock weeks, eve and LBA days', () => {
    const s = fixture();
    expect(phaseOf(D0, s).phase).toBe('course');
    expect(phaseOf('2027-01-21', s).phase).toBe('ptPrep');
    expect(phaseOf('2027-01-25', s).phase).toBe('pt');
    expect(phaseOf('2027-05-01', s).phase).toBe('sprint');
    expect(phaseOf('2027-05-20', s).phase).toBe('mock');
    expect(phaseOf('2027-06-06', s).phase).toBe('eve');
    expect(phaseOf('2027-06-08', s)).toMatchObject({ phase: 'lba', examDay: 2 });
    expect(phaseOf('2027-06-10', s).phase).toBe('after');
  });

  it('sizes days by type and keeps PT days and rest days empty', () => {
    const s = fixture((x) => (x.settings.restDays = ['2027-01-06']));
    expect(dayTypeOf(D0, s)).toBe('school');
    expect(dayTypeOf('2027-01-09', s)).toBe('off'); // Saturday
    expect(minutesAvailable('2027-01-09', s)).toBe(s.settings.dayProfiles.off);
    expect(minutesAvailable('2027-01-25', s)).toBe(0);
    expect(minutesAvailable('2027-01-06', s)).toBe(0);
    expect(dayTypeOf('2027-05-03', s)).toBe('study');
  });

  it('takes a time set for a single day, and the next days take up what does not fit', () => {
    const s = fixture();
    const d = '2027-01-09'; // a Saturday
    const usual = planDay(d, s);
    const cut = fixture((x) => (x.settings.dayMinutes = { [d]: 30 }));
    expect(minutesAvailable(d, cut)).toBe(30);
    expect(usualMinutes(d, cut)).toBe(s.settings.dayProfiles.off);
    const p = planDay(d, cut);
    expect(p.minutesAvailable).toBe(30);
    expect(p.tasks.reduce((a, t) => a + t.minutes, 0)).toBeLessThanOrEqual(30);
    expect(p.tasks.reduce((a, t) => a + t.questions, 0)).toBeLessThan(usual.tasks.reduce((a, t) => a + t.questions, 0));
    expect(p.notes.join(' ')).toMatch(/You set 30 min for this day/);
    // the following day plans more new questions than it would have
    const next = '2027-01-10';
    const newQs = (st: PlannerState) =>
      forecast(st, d, 2)[1]
        .plan.tasks.filter((t) => t.mode === 'unseen')
        .reduce((a, t) => a + t.questions, 0);
    expect(newQs(cut)).toBeGreaterThan(newQs(s));
    expect(forecast(cut, d, 2)[1].date).toBe(next);
    // a rest day stays a rest day; the PT stays free
    const both = fixture((x) => {
      x.settings.dayMinutes = { [d]: 30, '2027-01-25': 60 };
      x.settings.restDays = [d];
    });
    expect(minutesAvailable(d, both)).toBe(0);
    expect(minutesAvailable('2027-01-25', both)).toBe(0);
  });
});

describe('spaced repetition', () => {
  // practices on the days given, with the gap the ladder expects, so each one counts as a review
  const at = (...xs: [number, number | null][]) => xs.map(([day, pct]) => ({ date: addDays(D0, day), pct, questions: 10 }));
  const std = reviewConfig({});

  it('steps on from the keep mark, skips a step 10 points above and goes back one step after a miss', () => {
    expect(stepOf({ practices: at([0, 80]) })).toBe(0);
    expect(stepOf({ practices: at([0, 80], [1, 80]) })).toBe(1);
    expect(stepOf({ practices: at([0, 80], [1, 90]) })).toBe(2);
    expect(stepOf({ practices: at([0, 80], [1, 90], [8, 60]) })).toBe(1);
    expect(stepOf({ practices: at([0, 90], [3, 90], [10, 90], [24, 90], [54, 90]) })).toBe(REVIEW_PRESETS.standard.length - 1);
  });

  it('starts again after a miss when set so', () => {
    const cfg = reviewConfig({ review: { preset: 'standard', afterMiss: 'restart' } });
    expect(stepOf({ practices: at([0, 80], [1, 90], [8, 60]) }, cfg)).toBe(0);
  });

  it('does not count practice long before the review is due', () => {
    // step 2 waits 7 days: practice after 1 and 2 days keeps the step, after 4 days it counts
    expect(stepOf({ practices: at([0, 80], [1, 90], [2, 90], [3, 90]) })).toBe(2);
    expect(stepOf({ practices: at([0, 80], [1, 90], [5, 80]) })).toBe(3);
  });

  it('gives a step extra for a pass that came late', () => {
    expect(stepOf({ practices: at([0, 80], [1, 80], [7, 80]) })).toBe(3);
  });

  it('uses the keep mark, the presets and own gaps', () => {
    const strict = reviewConfig({ review: { preset: 'standard', keepMark: 80 } });
    expect(stepOf({ practices: at([0, 80], [1, 78]) }, strict)).toBe(0);
    expect(stepOf({ practices: at([0, 80], [1, 78]) })).toBe(1);
    expect(reviewConfig({ review: { preset: 'gentle' } }).intervals).toEqual([2, 5, 12, 25, 45]);
    expect(reviewConfig({ review: { preset: 'intense', intervals: [1, 2, 5, 10] } }).intervals).toEqual([1, 2, 5, 10]);
    // gaps that make no sense fall back to the preset
    expect(reviewConfig({ review: { preset: 'intense', intervals: [3, 2, 5] } }).intervals).toEqual(REVIEW_PRESETS.intense);
    expect(validIntervals([1, 3])).toBe(false);
    // settings saved before there were any behave like the standard preset
    expect(std).toMatchObject({ intervals: REVIEW_PRESETS.standard, keepMark: 75, afterMiss: 'back', share: 0.45, beforeExams: true });
  });

  it('brings a topic back before its exam', () => {
    const s = fixture((x) =>
      x.logs.push(log({ pct: 95 }), log({ pct: 95, date: addDays(D0, 3) }), log({ pct: 95, date: addDays(D0, 10) })),
    );
    s.settings.learn = { memory: false }; // the ladder's own gaps
    const m = buildModel(s, null).topics['050-09'];
    // step 4 would wait 30 days; PT5 is 11 days after the last practice, so it comes back after 5 (half the days left)
    expect(nextDue(m, null, std)?.date).toBe(addDays(D0, 40));
    expect(nextDue(m, null, std, '2027-01-25')?.date).toBe(addDays(D0, 15));
    expect(nextDue(m, null, { ...std, beforeExams: false }, '2027-01-25')?.date).toBe(addDays(D0, 40));
  });

  it('gives reviews the share of the day that is set', () => {
    const minutes = (share: number) => {
      const s = fixture((x) => {
        x.settings.review = { preset: 'standard', share };
        for (const t of SUBJECT['050'].topics) x.logs.push(log({ topics: [t.id], pct: 80 }));
      });
      const plan = planDay(addDays(D0, 1), s);
      return plan.tasks.filter((t) => t.mode === 'review').reduce((a, t) => a + t.minutes, 0);
    };
    expect(minutes(0.2)).toBeLessThan(minutes(0.7));
  });

  it('forecasts the reviews of the next days', () => {
    const s = fixture((x) => x.logs.push(log({ pct: 80 }), log({ topics: ['050-01'], pct: 90, date: addDays(D0, 1) })));
    const f = reviewForecast(s, addDays(D0, 1), 7);
    expect(f.days).toHaveLength(7);
    // 050-09 is due today, the Air Law lesson brings 010-07 in today, 050-01 (strong start: step 1, 3 days) on day 4
    expect(f.days[0].topics).toBe(2);
    expect(f.days[3].topics).toBe(1);
    expect(f.days.reduce((a, d) => a + d.topics, 0)).toBe(3);
    expect(f.topics.map((t) => t.topic)).toEqual(['010-07', '050-09', '050-01']);
    expect(f.topics[1]).toMatchObject({ step: 0, steps: 5, lastPct: 80, overdue: 0 });
  });

  it('brings a topic back the next day after a weak score, before unseen questions', () => {
    const s = fixture((x) => x.logs.push(log({ pct: 60 })));
    const plan = planDay(addDays(D0, 1), s);
    const i = plan.tasks.findIndex((t) => t.mode === 'review' && t.subject === '050');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(plan.tasks[i].topics).toContain('050-09');
    expect(plan.tasks.findIndex((t) => t.mode === 'unseen' && t.bank === 'atplq')).toBeGreaterThan(i);
  });

  it('plans no after-lesson review for a lesson more than 3 days ago', () => {
    const s = fixture();
    const late = planDay(addDays(D0, 4), s);
    expect(late.tasks.some((x) => x.mode === 'afterLesson')).toBe(false);
    expect(planDay(addDays(D0, 3), s).tasks.some((x) => x.mode === 'afterLesson')).toBe(true);
    // the forecast leaves old lessons out too
    expect(reviewForecast(s, addDays(D0, 10), 7).topics.some((t) => t.afterLesson)).toBe(false);
  });

  it('plans an after-lesson review for a topic taught yesterday', () => {
    const plan = planDay(addDays(D0, 1), fixture());
    const t = plan.tasks.find((x) => x.bank === 'atplq' && x.mode === 'afterLesson');
    expect(t).toMatchObject({ subject: '010', topics: ['010-07'] });
  });
});

describe('daily plan', () => {
  it('fills the day with tasks that fit the available minutes', () => {
    const s = fixture();
    const plan = planDay(addDays(D0, 1), s);
    const used = plan.tasks.reduce((a, t) => a + t.minutes, 0);
    expect(plan.tasks.length).toBeGreaterThan(0);
    expect(used).toBeLessThanOrEqual(plan.minutesAvailable + 5);
    expect(used).toBeGreaterThan(plan.minutesAvailable * 0.6);
    for (const t of plan.tasks) {
      // a lesson's FreeTAS pool is planned whole, whatever its size
      if (!(t.bank === 'freetas' && t.mode === 'unseen')) expect(t.questions % 5).toBe(0);
      expect(t.steps.length).toBeGreaterThan(2);
    }
  });

  it('only gives unseen questions from finished subjects and taught topics', () => {
    const s = fixture();
    const plan = planDay(addDays(D0, 1), s);
    for (const t of plan.tasks.filter((x) => x.mode === 'unseen')) {
      const avail = availableTopics(s, t.subject, addDays(D0, 1));
      for (const id of t.topics) expect(avail).toContain(id);
    }
    expect(availableTopics(s, '010', addDays(D0, 1))).toEqual(['010-07']);
    expect(availableTopics(s, '022', addDays(D0, 1))).toEqual([]);
  });

  it('puts FreeTAS first for the PT subjects during PT prep', () => {
    const plan = planDay('2027-01-21', fixture());
    expect(plan.phase).toBe('ptPrep');
    const ft = plan.tasks.filter((t) => t.bank === 'freetas');
    expect(ft.length).toBeGreaterThan(0);
    for (const t of ft) expect(['050', '010']).toContain(t.subject);
    expect(plan.tasks[0].bank).toBe('freetas');
  });

  it('plans timed mocks in the mock weeks and the last 100 before the LBA', () => {
    const s = fixture();
    const mock = planDay('2027-05-20', s);
    expect(mock.tasks.some((t) => t.mode === 'mock')).toBe(true);
    const late = planDay('2027-06-01', s);
    expect(late.tasks.some((t) => t.mode === 'last100')).toBe(true);
  });

  it('gives every subject its final check before the LBA, each in exam time, however slow your pace is', () => {
    const s = fixture((x) => {
      x.settings.speed = 3;
      x.settings.learn = { ...x.settings.learn, pace: false };
      for (const e of SUBJECTS) x.subjectStatus[e.code] = 'finished';
    });
    const w = lbaWindow(s, D0)!;
    const checked: Task[] = [];
    for (let d = addDays(w.start, -s.settings.last100Days); d < addDays(w.start, -1); d = addDays(d, 1)) {
      const plan = planDay(d, s);
      const finals = plan.tasks.filter((t) => t.mode === 'last100');
      for (const t of finals) expect(t.minutes).toBe(examTime(t.subject, t.questions));
      // never a day of final checks only, but for the last one
      if (d < addDays(w.start, -2)) expect(plan.tasks.length).toBeGreaterThan(finals.length);
      checked.push(...finals);
      s.logs = [...s.logs, ...plan.tasks.map((t) => log({ ...t, date: d, pct: 80 }))];
    }
    expect(new Set(checked.map((t) => t.subject)).size).toBe(13);
  });

  it('sizes a final check by the time left: 100 when there is enough, one exam at least', () => {
    expect(finalCheckSize('050', 2000, 4000)).toBe(100);
    expect(finalCheckSize('032', 2000, 1500)).toBe(75);
    expect(finalCheckSize('050', 2000, 100)).toBe(85);
    expect(finalCheckSize('031', 2000, 100)).toBe(25);
  });

  it('gives every subject one mock before a second, then the one furthest under the safe mark', () => {
    const mocked = (over: Record<string, number>) =>
      fixture((x) => {
        for (const e of SUBJECTS)
          x.logs.push(log({ date: '2027-05-13', subject: e.code, topics: [], mode: 'mock', questions: 40, pct: over[e.code] ?? 90 }));
        x.logs = x.logs.filter((l) => l.mode !== 'mock' || over[l.subject] !== 0);
      });
    const mocks = (s: PlannerState) => planDay('2027-05-20', s).tasks.filter((t) => t.mode === 'mock');
    expect(
      mocks(mocked({ '090': 0, '010': 60 }))
        .slice(0, 2)
        .map((t) => t.subject),
    ).toEqual(['090', '010']);
    expect(mocks(mocked({ '010': 82, '040': 62 }))[0].subject).toBe('040');
  });

  it('starts new questions with the subtopic you score worst in, then goes on in order', () => {
    const subs = SUBJECT['050'].topics.find((t) => t.id === '050-09')!.subtopics.map((x) => x.id);
    const weak = subs[3];
    const plan = (correct: number) => {
      const s = fixture((x) => {
        x.logs = [
          log({
            date: addDays(D0, -9),
            subtopics: [weak],
            parts: [{ id: weak, questions: 10, correct }],
            questions: 10,
            pct: correct * 10,
          }),
        ];
        // everything else is seen
        for (const sub of SUBJECTS)
          for (const t of sub.topics)
            if (t.id !== '050-09') x.logs.push(log({ date: addDays(D0, -9), subject: sub.code, topics: [t.id], questions: 5000, pct: 90 }));
        x.settings.questionTotals = { atplq: Object.fromEntries(subs.map((id) => [id, 40])) };
      });
      for (let i = 0; i < 40; i++) {
        const t = planDay(addDays(D0, i), s).tasks.find((x) => x.mode === 'unseen' && x.topics[0] === '050-09');
        if (t) return t;
      }
      return null;
    };
    const poor = plan(4)!;
    expect(poor.subtopics!.slice(0, 2)).toEqual([weak, subs[0]]);
    expect(poor.reason).toMatch(/is at 40 %, so more of it now/);
    const good = plan(9)!;
    expect(good.subtopics![0]).toBe(subs[0]);
    expect(good.reason).not.toMatch(/more of it now/);
  });

  it('gives the wrong answers of the mock that went worst today, once there is one', () => {
    const s = fixture();
    const wrong = (x: PlannerState) => planDay('2027-05-20', x).tasks.find((t) => t.mode === 'wrong')!;
    const asked = planDay('2027-05-20', s).tasks.filter((t) => t.mode === 'mock');
    expect(asked.length).toBeGreaterThan(1);
    for (const worst of asked) {
      const logs = asked.map((t) =>
        log({ date: '2027-05-20', subject: t.subject, topics: [], mode: 'mock', questions: 40, pct: t === worst ? 61 : 88 }),
      );
      const set = wrong({ ...s, logs: [...s.logs, ...logs] });
      expect(set.subject).toBe(worst.subject);
      expect(set.reason).toContain('61 %');
    }
  });

  it('starts a topic never practised first in the mock weeks, however small it is', () => {
    const s = fixture((x) => {
      for (const sub of SUBJECTS) {
        x.subjectStatus[sub.code] = 'finished';
        for (const t of sub.topics)
          if (t.id !== '050-10') x.logs.push(log({ date: '2027-05-15', subject: sub.code, topics: [t.id], questions: 20, pct: 80 }));
      }
    });
    const first = planDay('2027-05-20', s).tasks.find((t) => t.mode === 'unseen')!;
    expect(first.topics[0]).toBe('050-10');
  });

  it('keeps a mock-week day within the time you gave it', () => {
    const day = '2027-06-01';
    const s = fixture();
    const with_ = (m: number) => planDay(day, { ...s, settings: { ...s.settings, dayMinutes: { [day]: m } } });
    for (const m of [5, 30, 60]) expect(with_(m).tasks.reduce((a, t) => a + t.minutes, 0)).toBeLessThanOrEqual(m + 5);
    // with enough time the last 100 come as before
    expect(with_(300).tasks.some((t) => t.mode === 'last100')).toBe(true);
  });

  it('never plans more new questions on a topic than it has left, nor the same set twice', () => {
    const code = '070' as const;
    const topics = SUBJECT[code].topics.map((t) => t.id);
    for (const seen of [0.3, 0.6, 0.8, 0.9]) {
      const s = fixture((x) => {
        x.subjectStatus = { [code]: 'finished' };
        x.timetable = [];
        x.exams = x.exams.filter((e) => e.kind === 'lba');
        x.settings.dayMinutes = { [D0]: 170 };
        const m = buildModel({ ...x, logs: [] }, D0, 'atplq');
        x.logs = topics.map((t) =>
          log({ subject: code, topics: [t], date: addDays(D0, -1), questions: Math.round(m.topics[t].total * seen), pct: 90 }),
        );
      });
      const m = buildModel(s, D0, 'atplq');
      const sets = planDay(D0, s).tasks.filter((t) => t.mode === 'unseen');
      expect(sets.length).toBeGreaterThan(0);
      expect(new Set(sets.map((t) => [...t.topics].sort().join())).size).toBe(sets.length);
      for (const t of topics) {
        const n = sets.filter((x) => x.topics.join() === t).reduce((a, x) => a + x.questions, 0);
        expect(n).toBeLessThanOrEqual(Math.max(5, m.topics[t].total - m.topics[t].seen));
      }
    }
  });

  it('keeps the exam eve light', () => {
    const plan = planDay('2027-06-06', fixture());
    expect(plan.tasks.every((t) => t.mode === 'wrong')).toBe(true);
    expect(plan.tasks.reduce((a, t) => a + t.questions, 0)).toBeLessThanOrEqual(30);
  });

  it('moves the least covered topics first', () => {
    const s = fixture((x) => {
      x.subjectStatus = { '031': 'finished' };
      x.timetable = [];
      for (const t of SUBJECT['031'].topics.slice(0, -1))
        x.logs.push(log({ subject: '031', topics: [t.id], questions: 30, date: '2026-12-20', pct: 90 }));
    });
    const plan = planDay(D0, s);
    const first = plan.tasks.find((t) => t.mode === 'unseen');
    expect(first?.topics[0]).toBe('031-06');
  });
});

describe('score of a subject', () => {
  const set = (id: string, topic: string, date: string, questions: number, pct: number, mode: Mode = 'unseen') => ({
    id,
    date,
    bank: 'atplq' as const,
    subject: '050' as SubjectCode,
    topics: topic ? [topic] : [],
    mode,
    questions,
    pct,
    source: 'manual' as const,
  });
  const scoreOf = (logs: ReturnType<typeof set>[], totals: Record<string, number>) =>
    buildModel(
      fixture((x) => {
        x.logs = logs;
        x.settings.questionTotals = { atplq: totals };
      }),
      null,
    );

  it('counts every topic by its share of the questions, not only the last sets', () => {
    const m = scoreOf(
      [
        set('a', '050-02', '2027-01-01', 40, 60),
        set('b', '050-01', '2027-01-02', 20, 90),
        set('c', '050-01', '2027-01-03', 20, 90),
        set('d', '050-01', '2027-01-04', 20, 90),
      ],
      { '050-01': 100, '050-02': 200 },
    );
    expect(m.subjects['050'].score).toBeCloseTo(70, 5);
  });

  it('gives a set of four questions the weight of four questions', () => {
    const m = scoreOf([set('a', '050-01', '2027-01-01', 36, 90), set('b', '050-01', '2027-01-02', 4, 0)], { '050-01': 100 });
    expect(m.topics['050-01'].score).toBeCloseTo(81, 5);
  });

  it('counts the last two mocks for half, and alone while no topic has a score', () => {
    const mocks = [
      set('m1', '', '2027-02-01', 84, 50, 'mock'),
      set('m2', '', '2027-02-02', 84, 70, 'mock'),
      set('m3', '', '2027-02-03', 84, 80, 'mock'),
    ];
    expect(scoreOf(mocks, { '050-01': 100 }).subjects['050'].score).toBeCloseTo(75, 5);
    expect(scoreOf([...mocks, set('a', '050-01', '2027-01-01', 20, 85)], { '050-01': 100 }).subjects['050'].score).toBeCloseTo(80, 5);
  });
});

describe('model', () => {
  it('counts coverage from unseen sets and caps it at the topic total', () => {
    const s = fixture((x) => x.logs.push(log({ questions: 5000 })));
    const m = buildModel(s, null);
    expect(m.topics['050-09'].seen).toBe(m.topics['050-09'].total);
  });

  it('counts only saved results, never the figures a bank shows', () => {
    const s = fixture((x) => {
      x.settings.questionTotals = { atplq: { '050-09-01': 100 } };
      x.bankStats.atplq['050-09-01'] = { total: 100, seen: 90, correctPct: 99, wrongOpen: 7, updatedAt: '2027-01-02T10:00:00Z' };
      x.logs.push(log({ date: '2027-01-01', subtopics: ['050-09-01'], questions: 30 }));
      x.logs.push(log({ date: '2027-01-03', subtopics: ['050-09-01'], questions: 10, source: 'extension' }));
    });
    const m = buildModel(s, null).topics['050-09'];
    expect(m.subSeen['050-09-01']).toBe(40);
    expect(m.score).toBeNull();
    expect(m.wrongOpen).toBe(0);
    // a result deleted in History counts nowhere
    s.logs = s.logs.slice(0, 1);
    expect(buildModel(s, null).topics['050-09'].subSeen['050-09-01']).toBe(30);
  });
});

describe('question counts', () => {
  it('uses only the counts you entered, never the totals a bank shows', () => {
    const s = fixture((x) => {
      x.bankStats.atplq['050-09'] = { total: 999, seen: 10, updatedAt: '2027-01-02T10:00:00Z' };
    });
    const est = buildModel(s, null).topics['050-09'].total;
    expect(est).not.toBe(999);
    s.settings.questionTotals = { atplq: { '050-09': 240 } };
    expect(buildModel(s, null).topics['050-09'].total).toBe(240);
    expect(topicTotalOf(s, '050-09', 'atplq').source).toBe('entered');
  });

  it('adds up entered parts and shares out the rest of an entered subject by weight', () => {
    const met = SUBJECT['050'];
    const s = fixture((x) => {
      x.settings.questionTotals = { atplq: { '050': 1000, [met.topics[0].id]: 100 }, freetas: { '050': 300 } };
    });
    const m = buildModel(s, null);
    expect(m.subjects['050'].total).toBeGreaterThanOrEqual(995);
    expect(m.subjects['050'].total).toBeLessThanOrEqual(1005);
    expect(m.topics[met.topics[0].id].total).toBe(100);
    // FreeTAS keeps its own counts
    const ft = buildModel(s, null, 'freetas');
    expect(Math.abs(ft.subjects['050'].total - 300)).toBeLessThanOrEqual(met.topics.length);
    // every subtopic entered: the topic is their sum, the subject the sum of its topics once all are known
    const t = met.topics[1];
    s.settings.questionTotals = { atplq: Object.fromEntries(t.subtopics.map((x, i) => [x.id, 10 + i])) };
    const sum = t.subtopics.reduce((a, _, i) => a + 10 + i, 0);
    expect(topicTotalOf(s, t.id, 'atplq')).toEqual({ v: sum, source: 'parts' });
    expect(buildModel(s, null).topics[t.id].subTotal[t.subtopics[0].id]).toBe(10);
    expect(subjectTotalOf(s, '050', 'atplq').source).toBe('estimate');
  });

  it('still reads the old ATPLQ subject counts', () => {
    const s = fixture((x) => (x.settings.atplqSubjectTotals = { '050': 777 }));
    expect(subjectTotalOf(s, '050', 'atplq')).toEqual({ v: 777, source: 'entered' });
  });
});

describe('forecast', () => {
  it('produces a plan for every day and covers all subjects over the course', () => {
    const s = fixture((x) => {
      for (const sub of SUBJECTS) x.subjectStatus[sub.code] = 'finished';
    });
    const fc = forecast(s, D0, 21);
    expect(fc).toHaveLength(21);
    const seen = new Set(fc.flatMap((d) => d.plan.tasks.map((t) => t.subject)));
    expect(seen.size).toBeGreaterThanOrEqual(10);
  });

  it('makes no small set of new questions where one of the same subject is planned that day', () => {
    const s = fixture((x) => {
      for (const sub of SUBJECTS) x.subjectStatus[sub.code] = 'finished';
    });
    for (const { plan } of forecast(s, D0, 28)) {
      const unseen = plan.tasks.filter((t) => t.mode === 'unseen' && t.bank === 'atplq');
      for (const t of unseen) {
        if (t.questions >= SMALL_SET) continue;
        expect(unseen.filter((u) => u.subject === t.subject)).toHaveLength(1);
      }
      for (const t of unseen) expect(t.topics.length).toBeLessThanOrEqual(3);
    }
  });

  it('names a topic and a subtopic once in a set that gets a small rest of its own topic', () => {
    const s = fixture((x) => {
      x.subjectStatus = { '010': 'finished', '050': 'finished' };
      x.timetable = [];
      x.exams = x.exams.filter((e) => e.kind === 'lba');
      x.settings.dayMinutes = { [D0]: 480 };
      // new questions left per topic
      const left = [20, 0, 30, 5, 30, 0, 20, 0, 30, 20, 0, 30, 10, 90, 20, 5, 5, 20, 5, 0, 0, 30];
      x.logs = (['010', '050'] as const)
        .flatMap((c) => SUBJECT[c].topics.map((t) => ({ c, id: t.id })))
        .map(({ c, id }, i) =>
          log({
            date: addDays(D0, -1),
            subject: c,
            topics: [id],
            mode: 'unseen',
            questions: Math.max(0, topicTotalOf(x, id, 'atplq').v - left[i]),
            pct: 90,
          }),
        );
    });
    for (const t of planDay(D0, s).tasks) {
      expect(new Set(t.topics).size).toBe(t.topics.length);
      expect(new Set(t.subtopics).size).toBe(t.subtopics?.length ?? 0);
    }
  });

  it('puts two small sets on lessons of the same subject into one test', () => {
    const topics = ['022-01', '022-02', '022-03', '022-04'];
    const s = fixture((x) => {
      x.subjectStatus = { '022': 'inClass' };
      x.timetable = [{ id: 'a', date: D0, kind: 'class', subject: '022', topics, title: 'Instrumentation' }];
      x.settings.dayMinutes = { [D0]: 170 };
    });
    const sets = planDay(D0, s).tasks.filter((t) => t.mode === 'unseen');
    expect(sets.length).toBeGreaterThan(0);
    const small = sets.filter((t) => t.questions < SMALL_SET);
    for (const t of small)
      for (const u of small)
        if (t !== u && t.bank === u.bank && t.subject === u.subject) expect(new Set([...t.topics, ...u.topics]).size).toBeGreaterThan(3);
    // nothing is lost by it: the topics of today are all there, and the joined set says why it has several
    expect(new Set(sets.flatMap((t) => t.topics))).toEqual(new Set([...sets.flatMap((t) => t.topics), ...topics.slice(0, 2)]));
    expect(sets.some((t) => t.topics.length > 1 && t.reason.includes('one test instead of two'))).toBe(true);
  });

  it('keeps a frozen plan as it is', () => {
    const s = fixture();
    const p = planDay(D0, s);
    s.plans[D0] = p;
    s.logs.push(log({ pct: 40 }));
    expect(forecast(s, D0, 1)[0].plan).toBe(p);
  });
});

describe('following the course', () => {
  it('leaves more time on short school days, using lesson times', () => {
    const s = fixture((x) => {
      x.timetable = [
        { id: 'a', date: D0, kind: 'class', subject: '010', start: '08:00', end: '11:00' },
        { id: 'b', date: D0, kind: 'class', subject: '050', start: '10:30', end: '12:00' },
        { id: 'c', date: addDays(D0, 1), kind: 'class', subject: '010', start: '08:00', end: '16:00' },
        { id: 'd', date: addDays(D0, 2), kind: 'class', subject: '010' },
      ];
    });
    expect(classMinutes(s, D0)).toBe(240);
    const { school, off } = s.settings.dayProfiles;
    const short = minutesAvailable(D0, s);
    expect(short).toBeGreaterThan(school);
    expect(short).toBeLessThan(off);
    expect(minutesAvailable(addDays(D0, 1), s)).toBe(school);
    expect(minutesAvailable(addDays(D0, 2), s)).toBe(school);
  });

  it('practises today’s lesson the same evening', () => {
    const p = planDay(D0, fixture());
    const t = p.tasks.find((x) => x.bank === 'atplq' && x.topics.includes('010-07'));
    expect(t?.mode).toBe('unseen');
    expect(t?.reason).toMatch(/Today’s lesson/);
  });

  it('fills the time you chose for a short day with a longer set, not with a rest left empty', () => {
    // one slow subject and nothing due: half the day for the lesson, and the rest too short for a set of its own
    const day = (m: number, speed: number) =>
      planDay(
        D0,
        fixture((x) => {
          x.logs = [];
          x.timetable = [{ id: 'p', date: D0, kind: 'class', subject: '032', topics: ['032-01'], start: '09:00' }];
          x.settings.dayMinutes = { [D0]: m };
          x.settings.speed = speed;
        }),
      );
    for (const speed of [1, 1.15, 1.3])
      for (const m of [30, 45, 60, 90]) {
        const p = day(m, speed);
        const sum = p.tasks.reduce((a, t) => a + t.minutes, 0);
        const what = `${m} min: ${p.tasks.map((t) => `${t.mode} ${t.topics} ${t.questions}q ${t.minutes}m`).join(', ')}`;
        expect(sum, what).toBeGreaterThanOrEqual(m * 0.85);
        expect(sum, what).toBeLessThanOrEqual(m + 1);
      }
    // still one set, not two tiny ones
    expect(day(30, 1.15).tasks).toHaveLength(1);
  });

  it('plans no question set for tomorrow’s lesson: the preview is a short read', () => {
    const s = fixture((x) => {
      x.timetable.push({ id: 'n', date: addDays(D0, 1), kind: 'class', subject: '010', topics: ['010-04'], start: '09:00' });
    });
    expect(planDay(D0, s).tasks.some((t) => t.mode === 'preview')).toBe(false);
    const p = lessonPreview(s, D0)!;
    expect(p.date).toBe(addDays(D0, 1));
    expect(p.items[0]).toMatchObject({ topic: '010-04', start: '09:00', again: false });
    expect(p.items[0].overview?.points.length).toBeGreaterThan(0);
    // an old preview set still counts for nothing
    s.logs.push(log({ subject: '010', topics: ['010-04'], mode: 'preview', questions: 10, pct: 20 }));
    const m = buildModel(s, addDays(D0, 1)).topics['010-04'];
    expect(m.seen).toBe(0);
    expect(m.lastPractice).toBeNull();
  });

  it('names the subtopics FreeTAS asks most about, and looks past the weekend', () => {
    const fri = addDays(D0, 4);
    const mon = addDays(D0, 7);
    const s = fixture((x) => {
      x.timetable.push({ id: 'm', date: mon, kind: 'class', subject: '050', topics: ['050-09'] });
      x.bankStats.freetas['050-09-03'] = { total: 40, seen: 0, updatedAt: '2027-01-02T10:00:00Z' };
      x.bankStats.freetas['050-09-01'] = { total: 70, seen: 0, updatedAt: '2027-01-02T10:00:00Z' };
      x.settings.questionTotals = { atplq: { '050-09-04': 500 } };
    });
    const p = lessonPreview(s, fri)!;
    expect(p.date).toBe(mon);
    expect(p.items[0].askedFrom).toBe('freetas');
    expect(p.items[0].asked.map((a) => a.id)).toEqual(['050-09-01', '050-09-03']);
    // nothing from FreeTAS: the counts you entered for ATPLQ
    delete s.bankStats.freetas['050-09-01'];
    delete s.bankStats.freetas['050-09-03'];
    expect(lessonPreview(s, fri)!.items[0]).toMatchObject({ askedFrom: 'atplq', asked: [{ id: '050-09-04', questions: 500 }] });
    // no lessons within three days: no preview
    expect(
      lessonPreview(
        fixture((x) => (x.timetable = [])),
        D0,
      ),
    ).toBeNull();
  });

  it('has an overview for every topic of the syllabus', () => {
    for (const sub of SUBJECTS) for (const t of sub.topics) expect(OVERVIEWS[t.id], t.id).toBeDefined();
  });

  it('puts the subjects of a close progress test first', () => {
    const base = fixture((x) => {
      for (const sub of SUBJECTS) x.subjectStatus[sub.code] = 'finished';
      x.timetable = [];
      x.exams = x.exams.filter((e) => e.kind === 'lba');
    });
    const withPt = structuredClone(base);
    withPt.exams.push({ id: 'p', kind: 'pt', name: 'PT5', date: addDays(D0, 4), endDate: addDays(D0, 4), subjects: ['040'], prepDays: 0 });
    const q = (s: PlannerState) =>
      planDay(D0, s)
        .tasks.filter((t) => t.subject === '040')
        .reduce((a, t) => a + t.questions, 0);
    expect(q(withPt)).toBeGreaterThan(q(base));
    expect(planDay(D0, withPt).notes.join()).toMatch(/PT5/);
  });
});

describe('lessons without topics', () => {
  const noTopics = (over: (s: PlannerState) => void = () => {}) =>
    fixture((x) => {
      // the first Air Law lesson without topics too: the planner can't know what it covered
      x.timetable[0] = { ...x.timetable[0], topics: undefined };
      over(x);
    });

  it('plans no lesson set on guessed topics', () => {
    const p = planDay(D0, noTopics());
    expect(p.tasks.some((t) => t.subject === '010' && t.topics.length)).toBe(false);
    expect(p.tasks.some((t) => t.bank === 'freetas')).toBe(false);
    // finished subjects still get their questions
    expect(p.tasks.some((t) => t.bank === 'atplq' && t.mode === 'unseen')).toBe(true);
  });

  it('knows when a subject’s block before its progress test is over', () => {
    const s = noTopics();
    expect(blockDone(s, '010', addDays(D0, -1))).toBeNull();
    expect(blockDone(s, '010', D0)).toBeNull();
    // the evening of the last lesson before PT5, and after it
    expect(blockDone(s, '010', addDays(D0, 14))).toMatchObject({ pt: { id: 'pt5' }, last: addDays(D0, 14) });
    expect(blockDone(s, '010', addDays(D0, 16))?.pt?.id).toBe('pt5');
    expect(availableTopics(s, '010', addDays(D0, 13))).toEqual([]);
  });

  it('opens no topic class has not covered, also when the calendar holds no more lessons of the subject', () => {
    const after = addDays(D0, 16);
    // topics set for one lesson, one practised by yourself: those two, not the rest of the subject
    const s = noTopics((x) => {
      x.timetable[0] = { ...x.timetable[0], topics: ['010-05'] };
      x.logs.push(log({ subject: '010', date: addDays(D0, 2), topics: ['010-06'], questions: 20, pct: 60 }));
    });
    expect(blockDone(s, '010', after)).not.toBeNull();
    expect(availableTopics(s, '010', after)).toEqual(['010-05', '010-06']);
    for (let i = 0; i <= 25; i++)
      for (const t of planDay(addDays(D0, i), s).tasks.filter((t) => t.subject === '010' && t.mode === 'unseen' && t.bank === 'atplq'))
        for (const id of t.topics) expect(['010-05', '010-06']).toContain(id);
    // marked as finished: all of it
    expect(availableTopics({ ...s, subjectStatus: { ...s.subjectStatus, '010': 'finished' } }, '010', after)).toHaveLength(
      SUBJECT['010'].topics.length,
    );
  });

  it('opens a topic from the day you tick it as had in class', () => {
    const s = noTopics((x) => (x.settings.taughtTopics = { '010-05': addDays(D0, 3) }));
    expect(availableTopics(s, '010', addDays(D0, 2))).toEqual([]);
    expect(availableTopics(s, '010', addDays(D0, 3))).toEqual(['010-05']);
  });

  it('plans nothing on a topic you unticked as not had yet, though practised, until a later lesson on it', () => {
    const s = noTopics((x) => {
      x.logs.push(log({ subject: '010', date: D0, topics: ['010-05'], questions: 20, pct: 40 }));
      x.logs.push(log({ subject: '010', date: D0, topics: ['010-06'], questions: 20, pct: 40 }));
      x.settings.notTaught = { '010-05': addDays(D0, 1) };
    });
    const on = addDays(D0, 5);
    expect(availableTopics(s, '010', on)).toEqual(['010-06']);
    expect(weakTopics(s, 5, undefined, on).map((t) => t.id)).not.toContain('010-05');
    expect(reviewForecast(s, on).topics.map((t) => t.topic)).not.toContain('010-05');
    const topics = Array.from({ length: 12 }, (_, i) => planDay(addDays(D0, i + 1), s).tasks.flatMap((t) => t.topics)).flat();
    expect(topics).toContain('010-06');
    expect(topics).not.toContain('010-05');
    // a lesson on it after that day opens it again, and so does a finished subject
    const lesson = structuredClone(s);
    lesson.timetable.push({ id: 'later', date: addDays(D0, 3), kind: 'class', subject: '010', topics: ['010-05'] });
    expect(availableTopics(lesson, '010', addDays(D0, 2))).toEqual(['010-06']);
    expect(availableTopics(lesson, '010', on)).toEqual(['010-05', '010-06']);
    expect(availableTopics({ ...s, subjectStatus: { ...s.subjectStatus, '010': 'finished' } }, '010', on)).toContain('010-05');
  });

  it('asks only the subtopics had of a topic had in part, from the lesson or from your ticks', () => {
    const on = addDays(D0, 5);
    const subs = SUBJECT['010'].topics.find((t) => t.id === '010-05')!.subtopics.map((x) => x.id);
    const asked = (s: PlannerState) =>
      Array.from({ length: 14 }, (_, i) => planDay(addDays(D0, i), s).tasks.filter((t) => t.topics.includes('010-05'))).flat();
    // a lesson narrowed down to one subtopic; practice on the topic as a whole does not open the others
    const lesson = noTopics((x) => {
      x.timetable[0] = { ...x.timetable[0], topics: ['010-05'], subtopics: [subs[0]] };
      x.logs.push(log({ subject: '010', date: addDays(D0, 1), topics: ['010-05'], questions: 20, pct: 40 }));
    });
    expect(hadSoFar(lesson, on).partial.get('010-05')).toEqual([subs[0]]);
    expect(asked(lesson).some((t) => t.mode === 'review' || t.mode === 'afterLesson')).toBe(true);
    for (const t of asked(lesson)) expect(t.subtopics).toEqual([subs[0]]);
    // ticked on Progress: one more, then all, then none
    const tick = (s: PlannerState, ids: string[], d: string) => ({
      ...s,
      settings: { ...s.settings, ...withHad(s.settings, '010-05', ids, d) },
    });
    const two = tick(lesson, subs.slice(0, 2), on);
    expect(hadSoFar(two, on).partial.get('010-05')).toEqual(subs.slice(0, 2));
    expect(hadSoFar(tick(two, subs, on), on).partial.size).toBe(0);
    const none = tick(two, [], on);
    expect(hadSoFar(none, on).closed.has('010-05')).toBe(true);
    // set on a lesson of the past afterwards: that subtopic is had, the others stay unticked
    const e = { ...none.timetable[0], subtopics: [subs[0], subs[1]] };
    const opened = { ...none, settings: { ...none.settings, ...openedByLesson(none.settings, none.timetable[0], e, on) } };
    opened.timetable = opened.timetable.map((x) => (x.id === e.id ? e : x));
    expect(hadSoFar(opened, on).partial.get('010-05')).toEqual([subs[1]]);
  });

  it('mixes only topics had in class on a focus day', () => {
    const on = addDays(D0, 5);
    const s = noTopics((x) => {
      x.settings.taughtTopics = { '010-05': D0 };
      x.settings.focusDays = { [on]: { subject: '010', share: 'all' } };
      x.settings.questionTotals = { atplq: { '010-05': 20 } };
    });
    const ts = planDay(on, s).tasks.filter((t) => t.subject === '010' && t.bank === 'atplq');
    expect(ts.some((t) => t.mode === 'mixed')).toBe(true);
    for (const t of ts) expect(t.topics).toEqual(['010-05']);
  });

  it('says so when it does not know what class covered', () => {
    const only = (topics?: string[]) =>
      fixture((x) => {
        x.subjectStatus = {};
        x.exams = x.exams.filter((e) => e.kind === 'lba');
        x.timetable = [{ id: 'a', date: D0, kind: 'class', subject: '032', topics }];
      });
    expect(planDay(addDays(D0, 1), only()).notes.join()).toContain('No new questions yet in PERF');
    // Today asks about them by this
    expect(planDay(addDays(D0, 1), only()).notes.flatMap(untoldSubjects)).toEqual(['032']);
    expect(untoldSubjects('No new questions yet in M&B, PERF: the planner')).toEqual(['031', '032']);
    expect(untoldSubjects('Exam eve: only a light review.')).toEqual([]);
    expect(planDay(addDays(D0, 1), only(['032-01'])).notes.join()).not.toContain('No new questions yet');
  });

  it('opens a topic you practise yourself while the subject is in class', () => {
    const s = noTopics();
    const on = addDays(D0, 5);
    expect(availableTopics(s, '010', on)).toEqual([]);
    const own = (p: Partial<ResultLog>) => ({ ...s, logs: [log({ subject: '010', date: addDays(D0, 2), questions: 20, pct: 60, ...p })] });
    expect(availableTopics(own({ topics: ['010-05'] }), '010', on)).toEqual(['010-05']);
    // answers per subtopic count for their topic
    expect(availableTopics(own({ topics: [], parts: [{ id: '010-06-01', questions: 5, correct: 3 }] }), '010', on)).toEqual(['010-06']);
    // not before that day, not from a preview, not from a result on the whole subject
    expect(availableTopics(own({ topics: ['010-05'] }), '010', addDays(D0, 1))).toEqual([]);
    expect(availableTopics(own({ topics: ['010-05'], mode: 'preview' }), '010', on)).toEqual([]);
    expect(availableTopics(own({ topics: [] }), '010', on)).toEqual([]);
    // a subject still to come stays closed
    expect(availableTopics({ ...own({ topics: ['022-01'], subject: '022' }), timetable: [] }, '022', on)).toEqual([]);
  });

  it('does not take its own sets or a broad test as a sign that a topic was had, and asks', () => {
    const s = noTopics();
    const on = addDays(D0, 5);
    const own = (logs: Partial<ResultLog>[]) => ({
      ...s,
      logs: logs.map((p, i) => log({ id: `p${i}`, subject: '010', date: addDays(D0, 2), questions: 20, pct: 40, ...p })),
    });
    const planned = own([{ topics: ['010-05'], taskId: 't1' }]);
    expect(availableTopics(planned, '010', on)).toEqual([]);
    expect([...hadSoFar(planned, on).unsure]).toEqual(['010-05']);
    expect(weakTopics(planned, 5, undefined, on)).toEqual([]);
    for (let i = 3; i < 20; i++) expect(planDay(addDays(D0, i), planned).tasks.flatMap((t) => t.topics)).not.toContain('010-05');
    // one test over four topics, saved as four results
    const at = '2027-02-03T10:00:00Z';
    const broad = own(['010-01', '010-02', '010-05', '010-06'].map((t) => ({ topics: [t], at })));
    expect(availableTopics(broad, '010', on)).toEqual([]);
    expect(hadSoFar(broad, on).unsure.size).toBe(4);
    // once every exam is written, nobody is asked what class covered, and nothing is planned
    expect(hadSoFar({ ...broad, subjectStatus: { ...broad.subjectStatus, '010': 'inClass' } }, '2027-06-20').unsure.size).toBe(0);
    expect(planDay('2027-06-20', broad).tasks).toEqual([]);
    // your answer decides
    const yes = {
      ...planned,
      settings: {
        ...planned.settings,
        ...withHad(
          planned.settings,
          '010-05',
          SUBJECT['010'].topics.find((t) => t.id === '010-05')!.subtopics.map((x) => x.id),
          on,
        ),
      },
    };
    expect(availableTopics(yes, '010', on)).toEqual(['010-05']);
    expect(hadSoFar(yes, on).unsure.size).toBe(0);
    const no = { ...planned, settings: { ...planned.settings, ...withHad(planned.settings, '010-05', [], on) } };
    expect(hadSoFar(no, on).unsure.size).toBe(0);
    expect(availableTopics(no, '010', on)).toEqual([]);
  });

  it('keeps a practised topic in the prep days of the test that asks it, though nothing says class covered it', () => {
    // PT5 asks 010-09, and its prep days are on
    const s = {
      ...noTopics(),
      logs: [
        log({ id: 'p', subject: '010', topics: ['010-09'], date: '2027-01-15', questions: 20, pct: 40, bank: 'freetas', taskId: 't1' }),
      ],
    };
    const on = '2027-01-21';
    expect(planDay(on, s).phase).toBe('ptPrep');
    expect([...hadSoFar(s, on).unsure]).toEqual(['010-09']);
    const topics = (x: PlannerState) =>
      planDay(on, x)
        .tasks.filter((t) => t.bank === 'freetas')
        .flatMap((t) => t.topics);
    expect(topics(s)).toContain('010-09');
    // begun and not finished: the set stays as it is, and does not come a second time
    const plan = planDay(on, s);
    const set = plan.tasks.find((t) => t.bank === 'freetas' && t.topics.includes('010-09'))!;
    const part = log({
      id: 'half',
      subject: '010',
      topics: set.topics,
      date: on,
      questions: Math.ceil(set.questions / 3),
      skipped: set.questions - Math.ceil(set.questions / 3),
      pct: 60,
      bank: 'freetas',
      source: 'extension',
      taskId: set.id,
    });
    const after = refreshPlan(plan, { ...s, plans: { [on]: plan }, logs: [...s.logs, part] });
    const same = after.tasks.filter((t) => t.bank === 'freetas' && t.mode === set.mode && t.topics.join() === set.topics.join());
    expect(same.map((t) => [t.id, t.questions])).toEqual([[set.id, set.questions]]);
    // unless you said you have not had it
    const no = { ...s, settings: { ...s.settings, ...withHad(s.settings, '010-09', [], on) } };
    expect(topics(no)).not.toContain('010-09');
  });

  it('asks about past lessons without topics, and offers the last topic and the next ones', () => {
    const s = noTopics((x) => (x.timetable[0] = { ...x.timetable[0], topics: ['010-05'] }));
    const on = addDays(D0, 16);
    const open = lessonsToSet(s, on);
    expect(open.length).toBeGreaterThan(0);
    for (const e of open) expect(e.date < on && !e.topics?.length).toBe(true);
    expect(likelyTopics(s, open[0], 3)).toEqual(['010-05', '010-06', '010-07']);
    const skipped = { ...s, settings: { ...s.settings, asked: [lessonAskId(open[0])] } };
    expect(lessonsToSet(skipped, on)).toHaveLength(open.length - 1);
    // a finished subject needs no answer
    expect(lessonsToSet({ ...s, subjectStatus: { ...s.subjectStatus, '010': 'finished' } }, on).some((e) => e.subject === '010')).toBe(
      false,
    );
  });

  it('estimates topics from the lesson order', () => {
    const s = fixture((x) => {
      x.subjectStatus = {};
      x.timetable = Array.from({ length: 10 }, (_, i) => ({
        id: `m${i}`,
        date: addDays(D0, i),
        kind: 'class' as const,
        subject: '050' as const,
      }));
    });
    const est = estimatedTopics(s);
    expect(est.get('m0')).toEqual(['050-01']);
    expect([...est.keys()]).toHaveLength(10);
    expect(new Set([...est.values()].flat())).toEqual(new Set(SUBJECT['050'].topics.map((t) => t.id)));
    // the guess is only shown: no questions on guessed topics, also once the block is over
    expect(availableTopics(s, '050', addDays(D0, 4))).toEqual([]);
    expect(availableTopics(s, '050', addDays(D0, 9))).toEqual([]);
  });
});

describe('kept results stay right', () => {
  it('works counts out again once you enter new ones, and tests again once exams change', () => {
    const s = fixture();
    const before = topicTotalOf(s, '050-01', 'atplq').v;
    expect(topicTotalOf(s, '050-01', 'atplq').v).toBe(before);
    s.settings = { ...s.settings, questionTotals: { atplq: { '050-01': 123 } } };
    expect(topicTotalOf(s, '050-01', 'atplq')).toMatchObject({ v: 123, source: 'entered' });
    expect(progressTests(s).map((e) => e.id)).toEqual(['pt5']);
    s.exams = [
      ...s.exams,
      { id: 'pt6', kind: 'pt', name: 'PT6', date: '2027-03-01', endDate: '2027-03-01', subjects: ['050'], prepDays: 0 },
    ];
    expect(progressTests(s).map((e) => e.id)).toEqual(['pt5', 'pt6']);
  });

  it('adds days across months, years and clock changes', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
    expect(addDays('2027-10-31', -1)).toBe('2027-10-30');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays(addDays('2027-01-04', 400), -400)).toBe('2027-01-04');
  });
});

describe('catching up after missed days', () => {
  const day = (d: string, s: PlannerState): ResultLog => ({
    id: 'c' + d,
    date: d,
    bank: 'atplq',
    subject: '050',
    topics: ['050-01'],
    mode: 'unseen',
    questions: 20,
    pct: 80,
    minutes: minutesAvailable(d, s),
    source: 'manual',
  });
  // three full days, then two days with nothing done
  const missed = (over: (s: PlannerState) => void = () => {}) =>
    fixture((x) => {
      for (const i of [0, 1, 2]) x.logs.push(day(addDays(D0, i), x));
      over(x);
    });
  const TODAY = addDays(D0, 5);

  it('adds a little time today for what the last days left open, and says so', () => {
    const s = missed();
    const p = planDay(TODAY, s, [], TODAY);
    const open = minutesAvailable(addDays(D0, 3), s) + minutesAvailable(addDays(D0, 4), s);
    expect(p.catchUp).toBeGreaterThan(0);
    expect(p.catchUp).toBeLessThanOrEqual(Math.round(p.minutesAvailable * 0.25) + 5);
    expect(catchUpFor(s, TODAY, p.minutesAvailable)!.missed).toBe(open);
    // Today's comeback callout finds and retells this note
    expect(p.notes.filter(isCatchUpNote)).toHaveLength(1);
    expect(p.notes.find(isCatchUpNote)).toMatch(/^Catching up: about \d/);
    expect(p.tasks.reduce((a, t) => a + t.minutes, 0)).toBeGreaterThan(planDay(TODAY, s).tasks.reduce((a, t) => a + t.minutes, 0));
  });

  it('counts only days with nothing done: a day done in part may just not be logged in full', () => {
    const s = missed((x) => x.logs.push({ ...day(addDays(D0, 3), x), id: 'part', minutes: 10 }));
    expect(catchUpFor(s, TODAY, 300)!.missed).toBe(minutesAvailable(addDays(D0, 4), s));
  });

  it('days you took off are not missed time', () => {
    const off = missed((x) => (x.settings.restDays = [addDays(D0, 3), addDays(D0, 4)]));
    expect(catchUpFor(off, TODAY, 300)).toBeNull();
    const p = planDay(TODAY, off, [], TODAY);
    expect(p.catchUp).toBeUndefined();
    expect(p.notes.some(isCatchUpNote)).toBe(false);
    // one of the two days off: only the other counts
    const one = missed((x) => (x.settings.restDays = [addDays(D0, 4)]));
    expect(catchUpFor(one, TODAY, 300)!.missed).toBe(minutesAvailable(addDays(D0, 3), one));
  });

  it('only today: a day ahead or the forecast does not count days not lived yet as missed', () => {
    const s = missed();
    expect(planDay(TODAY, s).catchUp).toBeUndefined();
    expect(planDay(addDays(TODAY, 3), s, [], TODAY).catchUp).toBeUndefined();
  });

  it('not without results, when switched off, or once you made up for it', () => {
    expect(planDay(TODAY, fixture(), [], TODAY).catchUp).toBeUndefined();
    expect(
      planDay(
        TODAY,
        missed((x) => (x.settings.learn = { catchUp: false })),
        [],
        TODAY,
      ).catchUp,
    ).toBeUndefined();
    const made = missed((x) => {
      const extra = day(addDays(D0, 2), x);
      x.logs.push({ ...extra, id: 'more', minutes: (extra.minutes ?? 0) * 2 + 60 });
    });
    expect(planDay(TODAY, made, [], TODAY).catchUp).toBeUndefined();
  });
});

describe('the last weeks fit into the day', () => {
  const late = (over: (s: PlannerState) => void = () => {}) =>
    fixture((x) => {
      for (const c of SUBJECTS) x.subjectStatus[c.code] = 'finished';
      over(x);
    });
  const used = (s: PlannerState, d: string) => planDay(d, s).tasks.reduce((a, t) => a + t.minutes, 0);

  it('keeps the evening of an LBA day light, within its time', () => {
    const s = late();
    const p = planDay('2027-06-07', s);
    expect(p.tasks.length).toBeGreaterThan(0);
    expect(used(s, '2027-06-07')).toBeLessThanOrEqual(p.minutesAvailable + 5);
    // two sets in the half hour although five subjects come tomorrow, the weakest first
    expect(p.tasks).toHaveLength(2);
    const weak = late((x) => {
      for (const [c, pct] of [
        ['021', 90],
        ['022', 80],
        ['031', 88],
        ['032', 60],
        ['033', 92],
      ] as const)
        x.logs.push({
          id: c,
          date: '2027-05-20',
          bank: 'atplq',
          subject: c,
          topics: [],
          mode: 'mock',
          questions: 60,
          pct,
          source: 'manual',
        });
    });
    expect(planDay('2027-06-07', weak).tasks.map((t) => t.subject)).toEqual(['032', '022']);
  });

  it('moves a second last-100 set to the next day when it does not fit', () => {
    const s = late((x) => (x.settings.last100Days = 2));
    for (const d of ['2027-06-05', '2027-06-06']) {
      const p = planDay(d, s);
      expect(used(s, d)).toBeLessThanOrEqual(p.minutesAvailable * 1.1 + 5);
    }
  });
});

describe('after a progress test', () => {
  const AFTER = '2027-01-27'; // PT5 in the fixture is on 25–26 Jan
  const scored = (over: (s: PlannerState) => void = () => {}) =>
    fixture((x) => {
      x.exams = x.exams.map((e) => (e.id === 'pt5' ? { ...e, scores: { '050': 64, '010': 82 } } : e));
      x.logs.push({
        id: 'w',
        date: '2027-01-10',
        bank: 'atplq',
        subject: '050',
        topics: ['050-01'],
        mode: 'unseen',
        questions: 60,
        pct: 50,
        source: 'manual',
      });
      over(x);
    });
  const debrief = (s: PlannerState, d = AFTER) => planDay(d, s).tasks.find((t) => t.reason.includes('lowest result'));

  it('puts one ATPLQ set on the lowest result the day after, on its wrong answers', () => {
    const t = debrief(scored())!;
    expect(t).toMatchObject({ bank: 'atplq', subject: '050', mode: 'wrong' });
    expect(t.topics).toContain('050-01');
    expect(t.reason).toContain('PT5: MET was your lowest result (64 %)');
  });

  it('finds the lowest result on any day of a test over several days', () => {
    const s = scored((x) => {
      const pt5 = x.exams.find((e) => e.id === 'pt5')!;
      x.exams = x.exams.flatMap((e) =>
        e.id !== 'pt5'
          ? [e]
          : [
              { ...pt5, endDate: pt5.date, subjects: ['050'], scores: { '050': 64 } },
              { ...pt5, id: 'pt5b', date: pt5.endDate, subjects: ['010'], scores: { '010': 82 } },
            ],
      );
    });
    expect(debrief(s)).toMatchObject({ subject: '050', mode: 'wrong' });
  });

  it('goes once you have practised the subject in ATPLQ, after a week, or without results', () => {
    const done = scored((x) =>
      x.logs.push({
        id: 'd',
        date: AFTER,
        bank: 'atplq',
        subject: '050',
        topics: ['050-01'],
        mode: 'wrong',
        questions: 20,
        pct: 70,
        source: 'manual',
      }),
    );
    expect(debrief(done, addDays(AFTER, 1))).toBeUndefined();
    expect(debrief(scored(), addDays('2027-01-26', DEBRIEF_DAYS + 1))).toBeUndefined();
    expect(debrief(fixture())).toBeUndefined();
    expect(debrief(scored((x) => (x.exams = x.exams.map((e) => (e.id === 'pt5' ? { ...e, scores: { '050': 92 } } : e)))))).toBeUndefined();
  });

  it('gives a mixed set when there are no wrong answers to go over', () => {
    const t = debrief(scored((x) => (x.logs = x.logs.filter((l) => l.id !== 'w'))))!;
    expect(t.mode).toBe('mixed');
  });
});

describe('ATPLQ aimed at the LBA', () => {
  const ts = SUBJECT['022'].topics;
  const heavy = [...ts].sort((a, b) => b.weight - a.weight)[0].id;
  const s22 = (over: (s: PlannerState) => void = () => {}) =>
    fixture((x) => {
      x.timetable = [];
      x.subjectStatus = { '022': 'finished' };
      x.exams = x.exams.filter((e) => e.kind === 'lba');
      x.settings.questionTotals = { atplq: Object.fromEntries(ts.map((t) => [t.id, 100])) };
      over(x);
    });
  const unseen = (s: PlannerState) => planDay(D0, s).tasks.filter((t) => t.bank === 'atplq' && t.mode === 'unseen' && t.subject === '022');

  it('puts new questions first on the topic that counts most in the exam, and says so', () => {
    expect(lbaWeight(heavy)).toBeGreaterThanOrEqual(LBA_HEAVY);
    // a bit of every topic done, a little more of the heavy one: coverage alone would pick another topic
    const s = s22((x) => {
      for (const t of ts)
        x.logs.push({
          id: t.id,
          date: addDays(D0, -2),
          bank: 'atplq',
          subject: '022',
          topics: [t.id],
          mode: 'unseen',
          questions: t.id === heavy ? 15 : 10,
          pct: 80,
          source: 'manual',
        });
    });
    const first = unseen(s)[0];
    expect(first.topics).toEqual([heavy]);
    expect(first.reason).toContain('counts a lot in the LBA');
  });

  it('still starts an untouched topic before a heavy one you have nearly done', () => {
    const s = s22((x) => {
      x.logs.push({
        id: 'h',
        date: addDays(D0, -2),
        bank: 'atplq',
        subject: '022',
        topics: [heavy],
        mode: 'unseen',
        questions: 90,
        pct: 85,
        source: 'manual',
      });
    });
    const first = unseen(s)[0];
    expect(first.topics).not.toEqual([heavy]);
    expect(first.reason).not.toContain('% of this topic seen');
  });
});

describe('FreeTAS only before a progress test', () => {
  const PT3 = '2027-02-15';
  const pt3 = (over: (s: PlannerState) => void = () => {}) =>
    fixture((x) => {
      x.timetable = [];
      for (const c of ['050', '061', '081'] as SubjectCode[]) x.subjectStatus[c] = 'finished';
      x.exams = x.exams.filter((e) => e.kind === 'lba');
      x.exams.push({ id: 'p3', kind: 'pt', name: 'PT 3', date: PT3, endDate: '2027-02-16', subjects: ['050', '061', '081'], prepDays: 4 });
      // the FreeTAS counts taken over (Counts › FreeTAS): every test's questions per topic
      const totals: Record<string, number> = {};
      for (const p of Object.values(FREETAS_PT_POOLS)) for (const [id, n] of Object.entries(p)) totals[id] = (totals[id] ?? 0) + n;
      x.settings.questionTotals = { freetas: totals };
      over(x);
    });
  const windowOn = (s: PlannerState, d: string) => ptWindow(s, d, buildModel(s, d, 'freetas'), (c) => minutesPerQuestion(s, c, 'freetas'));
  const start = (s: PlannerState) => {
    for (let d = D0; d < PT3; d = addDays(d, 1)) if (windowOn(s, d)) return d;
    return null;
  };
  const inPool = (topic: string) => (FREETAS_PT_POOLS.PT3[topic] ?? 0) > 0;

  it('tells when FreeTAS for the test starts, then how far along you are', () => {
    const s = pt3();
    const first = start(s)!;
    expect(ptStatus(s, addDays(first, -(PT_STATUS_AHEAD + 1)))).toBeNull();
    const before = ptStatus(s, addDays(first, -3))!;
    expect(before).toMatchObject({ on: false, start: first, seen: 0, pct: null });
    const total = Object.entries(FREETAS_PT_POOLS.PT3)
      .filter(([id]) => ['050', '061', '081'].includes(id.slice(0, 3)))
      .reduce((a, [, n]) => a + n, 0);
    expect(before.total).toBe(total);
    // a topic only PT 3 asks about, so no earlier test's questions count first
    const only3 = (id: string) => Object.entries(FREETAS_PT_POOLS).every(([k, p]) => k === 'PT3' || !p[id]);
    const topic = Object.keys(FREETAS_PT_POOLS.PT3).find((id) => ['050', '061', '081'].includes(id.slice(0, 3)) && only3(id))!;
    const done = pt3((x) => {
      x.logs.push({
        id: 'ft1',
        date: addDays(first, -5),
        bank: 'freetas',
        subject: topic.slice(0, 3) as SubjectCode,
        topics: [topic],
        mode: 'unseen',
        questions: 20,
        pct: 70,
        source: 'manual',
      });
    });
    const on = ptStatus(done, addDays(first, -3))!;
    expect(on.seen).toBe(20);
    expect(on.pct).toBe(70);
    // a set of the day itself counts at once
    expect(ptStatus(done, addDays(first, -5))!.seen).toBe(20);
    expect(ptStatus(done, addDays(first, -6))!.seen).toBe(0);
  });

  it('plans only topics had in class before the prep days of the test, then the rest of its pool too', () => {
    const s = pt3((x) => {
      x.subjectStatus['050'] = 'inClass';
      x.settings.taughtTopics = { '050-04': D0 };
      // only this subject, so it gets all of FreeTAS's time
      x.exams = x.exams.map((e) => (e.id === 'p3' ? { ...e, subjects: ['050'] } : e));
    });
    const met = (d: string) =>
      planDay(d, s)
        .tasks.filter((t) => t.bank === 'freetas' && t.subject === '050' && t.mode === 'unseen')
        .flatMap((t) => t.topics);
    const early: string[] = [];
    let d = start(s)!;
    for (; !windowOn(s, d)!.prep; d = addDays(d, 1)) early.push(...met(d));
    expect(new Set(early)).toEqual(new Set(['050-04']));
    const prep: string[] = [];
    for (; d < PT3; d = addDays(d, 1)) prep.push(...met(d));
    expect(prep.some((t) => t !== '050-04')).toBe(true);
  });

  it('finds the first FreeTAS day of a test, also of one after the next', () => {
    const s = pt3();
    const first = start(s)!;
    const p3 = s.exams.find((e) => e.id === 'p3')!;
    expect(ptStart(s, D0, p3)).toBe(first);
    expect(ptStart(s, first, p3)).toBe(first);
    expect(ptStart(s, D0, p3, undefined, addDays(first, -1))).toBeNull();
    // a test before it: its window comes only once that one is over
    const two = pt3((x) =>
      x.exams.push({
        id: 'p2',
        kind: 'pt',
        name: 'PT 2',
        date: addDays(first, 5),
        endDate: addDays(first, 5),
        subjects: ['050'],
        prepDays: 2,
      }),
    );
    const after = ptStart(
      two,
      D0,
      two.exams.find((e) => e.id === 'p3')!,
    )!;
    expect(after > addDays(first, 5)).toBe(true);
  });

  it('counts questions done on a topic for the earliest test that has it, not a later one', () => {
    // 050-04 is in PT 2 (71) and PT 3 (45): 20 done before PT 2 are PT 2's
    const s = pt3((x) => {
      x.exams = x.exams.map((e) => (e.id === 'p3' ? { ...e, name: 'PT 2', subjects: ['050'] } : e));
      x.logs.push({
        id: 'f',
        date: D0,
        bank: 'freetas',
        subject: '050',
        topics: ['050-04'],
        mode: 'unseen',
        questions: 20,
        pct: 80,
        source: 'manual',
      });
    });
    const pool = ptPool(
      s,
      s.exams.find((e) => e.id === 'p3')!,
      buildModel(s, addDays(D0, 1), 'freetas'),
    );
    expect(pool.find((p) => p.topic === '050-04')).toMatchObject({ count: 71, left: 51 });
  });

  it('keeps the whole pool of a known test when its subjects are only guessed from the timetable', () => {
    const s = pt3((x) => {
      x.exams = x.exams.map((e) => (e.id === 'p3' ? { ...e, name: 'PT 4', subjects: [] } : e));
      x.timetable = [{ id: 'l', date: D0, kind: 'class', subject: '010', title: 'Air Law' }];
    });
    const pt = progressTests(s).find((e) => e.id === 'p3')!;
    const total = ptPool(s, pt, buildModel(s, D0, 'freetas')).reduce((a, p) => a + p.count, 0);
    expect(total).toBe(Object.values(FREETAS_PT_POOLS.PT4).reduce((a, n) => a + n, 0));
  });

  it('sizes FreeTAS topics at least as the exports had them when no counts were taken over', () => {
    const s = fixture();
    expect(topicTotalOf(s, '081-06', 'freetas').v).toBeGreaterThanOrEqual(FREETAS_PT_POOLS.PT4['081-06']);
  });

  it('plans no FreeTAS on a course day far from a progress test after a lesson whose topics you did not set', () => {
    const s = fixture((x) => {
      x.settings.questionTotals = { freetas: { '010-07': 37 } };
      x.timetable = x.timetable.map((e) => (e.id === 'c1' ? { ...e, topics: undefined } : e));
    });
    const p = planDay(D0, s);
    expect(p.tasks.some((t) => t.bank === 'freetas')).toBe(false);
  });

  it('puts FreeTAS on a lesson whose topics you set first, then ATPLQ on it, for two days', () => {
    const s = fixture((x) => (x.settings.questionTotals = { freetas: { '010-07': 37 } }));
    const p = planDay(D0, s);
    expect(p.tasks[0]).toMatchObject({ bank: 'freetas', mode: 'unseen', topics: ['010-07'], questions: 37 });
    expect(p.tasks[0].reason).toMatch(/^Today’s lesson: the school’s FreeTAS questions on it first \(all 37 not seen yet\), then ATPLQ\./);
    expect(p.tasks[1]).toMatchObject({ bank: 'atplq', topics: ['010-07'] });
    expect(p.tasks.filter((t) => t.bank === 'freetas')).toHaveLength(1);
    // not done: still there two days later, not on the third
    expect(planDay(addDays(D0, 2), s).tasks[0]).toMatchObject({ bank: 'freetas', topics: ['010-07'] });
    expect(planDay(addDays(D0, 2), s).tasks[0].reason).toMatch(/^Your lesson on /);
    expect(planDay(addDays(D0, 3), s).tasks.some((t) => t.bank === 'freetas')).toBe(false);
    // 30 done on the day: the 7 left come the next day; all done: gone
    const part = fixture((x) => {
      x.settings.questionTotals = { freetas: { '010-07': 37 } };
      x.logs.push(log({ bank: 'freetas', subject: '010', topics: ['010-07'], questions: 30, pct: 70 }));
    });
    expect(planDay(addDays(D0, 1), part).tasks[0]).toMatchObject({ bank: 'freetas', questions: 7 });
    const done = fixture((x) => {
      x.settings.questionTotals = { freetas: { '010-07': 37 } };
      x.logs.push(log({ bank: 'freetas', subject: '010', topics: ['010-07'], questions: 37, pct: 70 }));
    });
    expect(planDay(addDays(D0, 1), done).tasks.some((t) => t.bank === 'freetas')).toBe(false);
  });

  it('keeps the lesson’s FreeTAS set first, cut to the time left, after practice outside the plan', () => {
    const s = fixture((x) => (x.settings.questionTotals = { freetas: { '010-07': 200 } }));
    const plan = planDay(D0, s);
    s.plans[D0] = plan;
    const room = plan.tasks.reduce((a, t) => a + t.minutes, 0);
    // practice outside the plan: the FreeTAS set no longer fits whole
    s.logs.push(log({ subject: '050', topics: ['050-01'], questions: 30, pct: 70, minutes: Math.round(room - plan.tasks[0].minutes / 2) }));
    const next = refreshPlan(plan, s, planDay(D0, s, [], D0));
    expect(next.tasks[0]).toMatchObject({ bank: 'freetas', topics: ['010-07'] });
    expect(next.tasks[0].questions).toBeLessThan(plan.tasks[0].questions);
    expect(next.tasks[0].questions).toBeGreaterThanOrEqual(5);
    expect(next.tasks[0].more).toBeGreaterThan(0);
  });

  it('says why a lesson gets no FreeTAS set', () => {
    // all of FreeTAS on the topic seen before
    const s = fixture((x) => {
      x.settings.questionTotals = { freetas: { '010-07': 20 } };
      x.logs.push(log({ date: addDays(D0, -20), bank: 'freetas', subject: '010', topics: ['010-07'], questions: 20, pct: 70 }));
    });
    const p = planDay(D0, s);
    expect(p.tasks.some((t) => t.bank === 'freetas')).toBe(false);
    expect(p.notes.join(' ')).toMatch(
      /No FreeTAS set for today’s lesson on 010-07: the planner counts 20 FreeTAS questions there and none you have not seen\. If FreeTAS has more, enter its count under Counts › FreeTAS\./,
    );
  });

  it('gives a big lesson pool at most half the day, the rest after', () => {
    const s = fixture((x) => (x.settings.questionTotals = { freetas: { '010-07': 900 } }));
    const p = planDay(D0, s);
    const ft = p.tasks.filter((t) => t.bank === 'freetas');
    expect(ft).toHaveLength(1);
    expect(ft[0].minutes).toBeLessThanOrEqual(p.minutesAvailable * 0.5 + 1);
    expect(ft[0].more).toBeGreaterThan(0);
  });

  it('starts early enough for the test’s own questions, and later the more of them you have done', () => {
    const s = pt3();
    const first = start(s)!;
    // earlier than the prep days set for the test: its pool does not fit into them
    expect(first < addDays(PT3, -4)).toBe(true);
    expect(planDay(addDays(first, -1), s).tasks.some((t) => t.bank === 'freetas')).toBe(false);
    const p = planDay(first, s);
    const ft = p.tasks.filter((t) => t.bank === 'freetas');
    expect(ft.length).toBeGreaterThan(0);
    // only the test's own questions, in the subjects set for it; ATPLQ for the rest of the day
    for (const t of ft) {
      expect(['050', '061', '081']).toContain(t.subject);
      expect(t.topics.length).toBeGreaterThan(0);
      for (const id of t.topics) expect(inPool(id)).toBe(true);
    }
    expect(p.tasks.some((t) => t.bank === 'atplq')).toBe(true);
    expect(p.notes.join(' ')).toMatch(/PT 3 on .*FreeTAS for it from now on/);
    expect(p.notes.filter(isPtNote)).toHaveLength(1);
    // half the pool done: starts later; all of it done: only in the prep days
    const pool = ptPool(
      s,
      s.exams.find((e) => e.id === 'p3')!,
      buildModel(s, D0, 'freetas'),
    );
    const done = (share: number) =>
      pt3((x) => {
        x.logs = pool.map((t) =>
          log({
            bank: 'freetas',
            subject: t.subject,
            topics: [t.topic],
            questions: Math.round(t.count * share),
            pct: 80,
            date: addDays(D0, -1),
          }),
        );
      });
    const half = start(done(0.5))!;
    expect(half > first).toBe(true);
    expect(start(done(1))).toBe(addDays(PT3, -4));
  });

  it('keeps the prep days on the test’s pool: its reviews and new questions', () => {
    const s = pt3(
      (x) => (x.logs = [log({ bank: 'freetas', subject: '050', topics: ['050-01'], questions: 30, pct: 60, date: '2027-02-01' })]),
    );
    const p = planDay(addDays(PT3, -3), s);
    expect(p.phase).toBe('ptPrep');
    const ft = p.tasks.filter((t) => t.bank === 'freetas');
    expect(ft.length).toBeGreaterThan(0);
    for (const t of ft) for (const id of t.topics) expect(inPool(id)).toBe(true);
  });

  it('gives the last day before a test to its subjects alone and ends it early', () => {
    const eve = addDays(PT3, -1);
    const s = pt3((x) => {
      x.settings.dayProfiles = { school: 420, off: 420, study: 420 };
      // an open lesson and an LBA subject due for review, neither in the test
      x.logs = [log({ bank: 'atplq', subject: '010', topics: ['010-05'], questions: 60, pct: 55, date: addDays(PT3, -12) })];
    });
    const asked = new Set(
      ptPool(
        s,
        s.exams.find((e) => e.date === PT3)!,
        buildModel(s, eve, 'freetas'),
      ).map((p) => p.subject),
    );
    const p = planDay(eve, s);
    expect(p.minutesAvailable).toBe(240);
    expect(p.tasks.length).toBeGreaterThan(0);
    for (const t of p.tasks) expect(asked.has(t.subject)).toBe(true);
    expect(p.tasks.reduce((a, t) => a + t.minutes, 0)).toBeLessThanOrEqual(255);
    expect(p.notes.join(' ')).toContain('the evening stays free');
    // the day before that stays full, and a time you set yourself wins
    expect(planDay(addDays(PT3, -2), s).minutesAvailable).toBe(420);
    const own = { ...s, settings: { ...s.settings, dayMinutes: { [eve]: 300 } } };
    expect(planDay(eve, own).minutesAvailable).toBe(300);
  });

  it('leaves no time of a prep day unused while the test’s questions are open', () => {
    const d = addDays(PT3, -2);
    for (let m = 100; m <= 200; m += 10) {
      const p = planDay(
        d,
        pt3((x) => (x.settings.dayMinutes = { [d]: m })),
      );
      expect(m - p.tasks.reduce((a, t) => a + t.minutes, 0)).toBeLessThan(12);
      // and no mixed test of a handful of questions to fill it
      for (const t of p.tasks) if (t.mode === 'mixed') expect(t.questions).toBeGreaterThanOrEqual(10);
    }
  });

  it('gives FreeTAS more of a prep day while the test’s questions would not be done in time, else your setting', () => {
    const share = (s: PlannerState) => {
      const p = planDay(addDays(PT3, -2), s);
      const min = (ts: typeof p.tasks) => ts.reduce((a, t) => a + t.minutes, 0);
      return { of: min(p.tasks.filter((t) => t.bank === 'freetas')) / p.minutesAvailable, notes: p.notes.join(' ') };
    };
    const short = share(pt3());
    expect(short.of).toBeGreaterThan(0.7);
    expect(short.of).toBeLessThanOrEqual(PREP_MOST + 0.05);
    expect(short.notes).toMatch(/More FreeTAS than usual today/);
    // everything answered already
    const done = share(
      pt3((x) => {
        for (const sub of SUBJECTS)
          for (const t of sub.topics)
            if (inPool(t.id))
              x.logs.push(log({ bank: 'freetas', subject: sub.code, topics: [t.id], questions: 3000, pct: 95, date: '2027-02-01' }));
      }),
    );
    expect(done.of).toBeLessThanOrEqual(0.65);
    expect(done.notes).not.toMatch(/More FreeTAS than usual/);
  });

  it('plans a topic’s new questions also on a day with a review of it', () => {
    // only this topic is open, and it is due for a review
    const s = pt3((x) => {
      for (const sub of SUBJECTS)
        for (const t of sub.topics)
          if (inPool(t.id) && t.id !== '050-02')
            x.logs.push(log({ bank: 'freetas', subject: sub.code, topics: [t.id], questions: 3000, pct: 95, date: addDays(PT3, -4) }));
      x.logs.push(log({ bank: 'freetas', subject: '050', topics: ['050-02'], questions: 10, pct: 50, date: '2027-02-01' }));
    });
    const ft = planDay(addDays(PT3, -3), s).tasks.filter((t) => t.bank === 'freetas' && t.topics.includes('050-02'));
    expect(ft.map((t) => t.mode)).toEqual(expect.arrayContaining(['review', 'unseen']));
  });

  describe('PT6, which asks all progress tests', () => {
    const PT6 = '2027-03-15';
    const all = (topic: string) => Object.values(FREETAS_PT_POOLS).reduce((a, p) => a + (p[topic] ?? 0), 0);
    const pt6 = (over: (s: PlannerState) => void = () => {}) =>
      pt3((x) => {
        x.exams = x.exams.map((e) => (e.id === 'p3' ? { ...e, id: 'p6', name: 'PT 6', date: PT6, endDate: PT6, subjects: [] } : e));
        over(x);
      });
    const ft = (s: PlannerState, d: string) => planDay(d, s).tasks.filter((t) => t.bank === 'freetas');

    it('knows its subjects without entering them: those of all the tests', () => {
      const b = ptBlocks(pt6())[0];
      expect(b.guessed).toBe(false);
      expect(b.subjects).toEqual(['010', '021', '022', '031', '032', '033', '040', '050', '061', '062', '081']);
    });
    // wrong answers in two MET topics from earlier tests
    const mistakes = (x: PlannerState) => {
      for (const [i, topic] of ['050-01', '050-04'].entries())
        x.logs.push({
          id: 'm' + i,
          date: '2027-01-02',
          bank: 'freetas',
          subject: '050',
          topics: [topic],
          mode: 'unseen',
          questions: 80,
          pct: 40,
          source: 'manual',
        });
    };

    it('asks every export’s questions, and what you did for earlier tests counts for it too', () => {
      const s = pt6(mistakes);
      const pool = ptPool(
        s,
        s.exams.find((e) => e.id === 'p6')!,
        buildModel(s, D0, 'freetas'),
      );
      expect(pool.reduce((a, p) => a + p.count, 0)).toBe(6883);
      expect(pool.find((p) => p.topic === '050-04')).toMatchObject({ count: all('050-04'), left: all('050-04') - 80 });
      expect(pool.find((p) => p.topic === '050-04')!.wrong).toBeGreaterThan(20);
    });

    it('starts early enough for your wrong answers and puts them first, then what is not seen yet', () => {
      // many mistakes from earlier tests: more than the prep days hold
      const s = pt6((x) => {
        for (const [i, topic] of Object.keys(FREETAS_LIST)
          .filter((t) => /^(050|061|081)/.test(t))
          .entries())
          x.logs.push({
            id: 'w' + i,
            date: '2027-01-02',
            bank: 'freetas',
            subject: topic.slice(0, 3) as SubjectCode,
            topics: [topic],
            mode: 'unseen',
            questions: 60,
            pct: 40,
            source: 'manual',
          });
      });
      let first: string | null = null;
      for (let d = D0; d < PT6; d = addDays(d, 1))
        if (ft(s, d).length) {
          first = d;
          break;
        }
      // before the prep days, but not weeks ahead for 6,000 unseen questions
      expect(first! < addDays(PT6, -4)).toBe(true);
      expect(first! > addDays(PT6, -30)).toBe(true);
      const sets = ft(s, first!);
      expect(sets[0]).toMatchObject({ mode: 'wrong', subject: '050' });
      expect(sets[0].reason).toContain('asks all progress tests');
      expect(planDay(first!, s).notes.join(' ')).toContain('open wrong answers first');
      // no subjects of its own to put first in ATPLQ
      expect(focusPT(s, addDays(PT6, -10))).toBeNull();
    });

    it('starts earlier when lessons take part of the days before it', () => {
      const wrongs = (x: PlannerState) => {
        for (const [i, topic] of Object.keys(FREETAS_LIST)
          .filter((t) => /^(050|061|081)/.test(t))
          .entries())
          x.logs.push(
            log({
              id: 'w' + i,
              date: '2027-01-02',
              bank: 'freetas',
              subject: topic.slice(0, 3) as SubjectCode,
              topics: [topic],
              questions: 40,
              pct: 40,
            }),
          );
      };
      const start = (s: PlannerState) => {
        const m = buildModel(s, D0, 'freetas');
        let d = D0;
        while (d < PT6 && !ptWindow(s, d, m, () => 2)) d = addDays(d, 1);
        return d;
      };
      const free = pt6(wrongs);
      const school = pt6((x) => {
        wrongs(x);
        for (let i = 1; i <= 25; i++)
          x.timetable.push({
            id: 'l' + i,
            date: addDays(PT6, -i),
            kind: 'class',
            subject: '070',
            title: 'OPS',
            topics: ['070-01'],
          } as PlannerState['timetable'][number]);
      });
      expect(start(school) < start(free)).toBe(true);
    });

    it('without wrong answers waits for the prep days, and has no pace line', () => {
      const s = pt6();
      expect(ft(s, addDays(PT6, -6))).toEqual([]);
      expect(ft(s, addDays(PT6, -3)).length).toBeGreaterThan(0);
      expect(ptForecast(s, D0, { from: PT6, subjects: ['050'], name: 'PT 6' })).toBeNull();
    });
  });

  it('takes the test’s subjects when the exports do not have it', () => {
    const s = pt3();
    const pt6 = {
      id: 'p6',
      kind: 'pt' as const,
      name: 'PT 7',
      date: '2027-03-15',
      endDate: '2027-03-15',
      subjects: ['033' as SubjectCode],
      prepDays: 3,
    };
    const pool = ptPool(s, pt6, buildModel(s, D0, 'freetas'));
    expect(pool.map((p) => p.topic)).toEqual(SUBJECT['033'].topics.map((t) => t.id));
  });

  it('counts each test’s pool as its export holds it', () => {
    const sums = Object.fromEntries(Object.entries(FREETAS_PT_POOLS).map(([k, p]) => [k, Object.values(p).reduce((a, b) => a + b, 0)]));
    expect(sums).toEqual({ PT1: 1122, PT2: 1536, PT3: 1578, PT4: 1347, PT5: 1338 });
    for (const p of Object.values(FREETAS_PT_POOLS)) for (const id of Object.keys(p)) expect(topicById(id)).toBeTruthy();
  });
});

describe('ATPLQ filters', () => {
  it('names every chosen country and keeps older single-country data working', () => {
    const s = defaultState().settings;
    expect(atplqCountriesOf(s)).toEqual(['Germany (LBA)']);
    s.atplqCountries = ['Germany (LBA)', 'Austria (Austro Control)'];
    const steps = stepsFor(
      { bank: 'atplq', subject: '050', mode: 'unseen', topics: ['050-09'], questions: 20, reason: '', minutes: 20 },
      s,
    );
    expect(steps.find((x) => x.startsWith('Filters:'))).toBe('Filters: Germany (LBA), Austria (Austro Control) + Only real exam questions');
  });
});

describe('ATPLQ bookmarks in the steps', () => {
  it('asks for bookmarks on new questions, Review later after reviews, Formula and Trap after mocks, nothing in FreeTAS', () => {
    const st = defaultState().settings;
    const steps = (bank: 'atplq' | 'freetas', mode: Task['mode']) =>
      stepsFor({ bank, subject: '050', mode, topics: ['050-09'], questions: 20, reason: '', minutes: 20 }, st);
    expect(steps('atplq', 'unseen').at(-1)).toMatch(/^Guessed\? Bookmark it as Review later/);
    expect(steps('atplq', 'review').at(-1)).toMatch(/Bookmark it as Review later/);
    expect(steps('atplq', 'wrong').at(-1)).toMatch(/Bookmark it as Review later/);
    expect(steps('atplq', 'mock').at(-1)).toMatch(/Question Bookmarks: read By heart and Trap/);
    for (const m of ['unseen', 'review', 'wrong', 'mock'] as const) expect(steps('freetas', m).join(' ')).not.toMatch(/Bookmark/i);
  });
});

describe('exams with subjects not known yet', () => {
  it('takes a progress test’s subjects from the lessons since the test before it', () => {
    const s = fixture((x) => {
      x.exams = x.exams.filter((e) => e.kind === 'lba');
      x.exams.push({ id: 'p5', kind: 'pt', name: 'Test 5', date: '2027-01-25', endDate: '2027-01-25', subjects: [], prepDays: 3 });
      x.exams.push({ id: 'p4', kind: 'pt', name: 'PT4', date: '2027-01-08', endDate: '2027-01-08', subjects: ['061'], prepDays: 0 });
      x.timetable = [
        { id: 'a', date: '2027-01-05', kind: 'class', subject: '061' }, // before PT4: not in PT5
        { id: 'b', date: '2027-01-11', kind: 'class', subject: '050' },
        { id: 'c', date: '2027-01-12', kind: 'class', subject: '050' },
        { id: 'd', date: '2027-01-13', kind: 'class', subject: '040' },
      ];
    });
    const pt5 = s.exams.find((e) => e.id === 'p5')!;
    expect(examSubjects(s, pt5)).toEqual({ subjects: ['050', '040'], estimated: true });
    expect(
      examSubjects(
        s,
        s.exams.find((e) => e.id === 'p4')!,
      ),
    ).toEqual({ subjects: ['061'], estimated: false });
    // the PT prep days plan FreeTAS for those subjects
    const prep = planDay('2027-01-22', s);
    expect(prep.tasks.some((t) => t.bank === 'freetas' && (t.subject === '050' || t.subject === '040'))).toBe(true);
  });

  it('takes them from the school’s question bank where it has the test', () => {
    const pt4 = { id: 'p4', kind: 'pt' as const, name: 'PT 4', date: '2027-01-25', endDate: '2027-01-25', subjects: [], prepDays: 3 };
    const s = fixture((x) => {
      x.exams = [...x.exams.filter((e) => e.kind === 'lba'), pt4];
      x.timetable = [{ id: 'b', date: '2027-01-11', kind: 'class', subject: '033' }]; // taught, but not asked
    });
    const { subjects, estimated } = examSubjects(s, pt4);
    expect(subjects).toEqual(['081', '050', '062', '010', '032', '022', '061']); // most questions first
    expect(estimated).toBe(true);
  });

  it('gives an LBA day without subjects every subject not set for another day', () => {
    const s = fixture((x) => {
      x.exams = x.exams.map((e) => (e.id === 'l1' || e.id === 'l3' ? { ...e, subjects: [] } : e));
    });
    const l1 = examSubjects(
      s,
      s.exams.find((e) => e.id === 'l1')!,
    );
    expect(l1.estimated).toBe(true);
    expect(l1.subjects).toContain('010');
    expect(l1.subjects).not.toContain('021'); // set for day 2
    expect(nextExamFor(s, '040', '2027-05-01')?.id).toBe('l1');
  });
});

describe('timeline', () => {
  it('splits the course into sections and marks the exams', () => {
    const s = fixture();
    const t = timeline(s)!;
    expect(t.start).toBe(D0);
    expect(t.end).toBe('2027-06-09');
    expect(t.sections.map((x) => x.kind)).toEqual(['course', 'ptPrep', 'course', 'sprint', 'mock', 'lba']);
    expect(t.sections[1]).toEqual({ kind: 'ptPrep', from: '2027-01-20', to: '2027-01-26' });
    expect(t.sections.at(-1)).toEqual({ kind: 'lba', from: '2027-06-07', to: '2027-06-09' });
    // sections follow each other without gaps
    for (let i = 1; i < t.sections.length; i++) expect(t.sections[i].from).toBe(addDays(t.sections[i - 1].to, 1));
    expect(t.marks).toEqual([
      { kind: 'pt', date: '2027-01-25', endDate: '2027-01-26', name: 'PT5' },
      { kind: 'lba', date: '2027-06-07', endDate: '2027-06-09', name: 'LBA' },
    ]);
  });
});

describe('the LBA as one period', () => {
  const id = (i: number) => `l${i}`;
  it('is one entry while the days are not known, one per day once they are', () => {
    expect(lbaEntries('2027-06-01', '2027-06-04', null, id)).toEqual([
      { id: 'l0', kind: 'lba', name: 'LBA', date: '2027-06-01', endDate: '2027-06-04', subjects: [], prepDays: 0 },
    ]);
    // Tue 1 to Mon 7 June: a weekday without subjects stays an exam day (subjects open), the weekend only with subjects
    const per = { '2027-06-01': ['010'], '2027-06-03': ['050', '081'], '2027-06-05': ['021'], '2027-06-09': ['022'] } as const;
    const days = lbaEntries('2027-06-01', '2027-06-07', per as unknown as Record<string, SubjectCode[]>, id);
    expect(days.map((e) => [e.name, e.date, e.subjects])).toEqual([
      ['LBA day 1', '2027-06-01', ['010']],
      ['LBA day 2', '2027-06-02', []],
      ['LBA day 3', '2027-06-03', ['050', '081']],
      ['LBA day 4', '2027-06-04', []],
      ['LBA day 5', '2027-06-05', ['021']],
      ['LBA day 6', '2027-06-07', []],
    ]);
  });

  it('reads the days back, also from entries made one by one', () => {
    const s = fixture();
    expect(lbaPeriods(s)).toMatchObject([
      {
        from: '2027-06-07',
        to: '2027-06-09',
        perDay: {
          '2027-06-07': ['010', '050', '081', '061', '090'],
          '2027-06-08': ['021', '022', '031', '032', '033'],
          '2027-06-09': ['040', '062', '070'],
        },
      },
    ]);
    // one entry without subjects: the period, no days
    const one = fixture(
      (x) => (x.exams = [...x.exams.filter((e) => e.kind !== 'lba'), ...lbaEntries('2027-06-07', '2027-06-10', null, id)]),
    );
    expect(lbaPeriods(one)).toMatchObject([{ from: '2027-06-07', to: '2027-06-10', perDay: {} }]);
    expect(phaseOf('2027-06-10', one).phase).toBe('lba');
  });
});

describe('the LBA in several sittings', () => {
  const ALL = SUBJECTS.map((x) => x.code);
  const day = (id: string, date: string, subjects: SubjectCode[] = [], scores?: Partial<Record<SubjectCode, number>>) => ({
    id,
    kind: 'lba' as const,
    name: id,
    date,
    endDate: date,
    subjects,
    prepDays: 0,
    ...(scores ? { scores } : {}),
  });
  const FIRST: SubjectCode[] = ['010', '050', '081', '090'];
  const rest = ALL.filter((c) => !FIRST.includes(c));
  const sat = (exams: PlannerState['exams']) =>
    fixture((x) => {
      x.exams = exams;
      for (const c of ALL) x.subjectStatus[c] = 'finished';
      x.logs = ALL.flatMap((c) =>
        SUBJECT[c].topics.map((t) => log({ subject: c, topics: [t.id], pct: 60, date: '2027-04-20', questions: 20 })),
      );
    });
  const two = () => sat([day('a', '2027-05-10', FIRST), day('b', '2027-05-14', []), day('c', '2027-07-12', rest)]);

  it('takes days close together as one sitting, each with its own mock weeks and eve', () => {
    const s = two();
    expect(lbaSittings(s).map((x) => [x.start, x.end])).toEqual([
      ['2027-05-10', '2027-05-14'],
      ['2027-07-12', '2027-07-12'],
    ]);
    const phases = ['2027-05-09', '2027-05-12', '2027-05-15', '2027-07-05', '2027-07-11', '2027-07-12', '2027-07-13'];
    expect(phases.map((d) => phaseOf(d, s).phase)).toEqual(['eve', 'lba', 'sprint', 'mock', 'eve', 'lba', 'after']);
    expect(timeline(s)!.marks.map((m) => m.name)).toEqual(expect.arrayContaining(['LBA 1', 'LBA 2']));
  });

  it('plans full days between them, only on the subjects still to come', () => {
    const s = two();
    for (const d of ['2027-05-15', '2027-05-20', '2027-06-10', '2027-07-01', '2027-07-09', '2027-07-11']) {
      const p = planDay(d, s);
      expect(p.tasks.length).toBeGreaterThan(0);
      for (const t of p.tasks) expect(FIRST).not.toContain(t.subject);
      if (phaseOf(d, s).phase === 'sprint')
        expect(p.tasks.reduce((a, t) => a + t.minutes, 0)).toBeGreaterThan(0.7 * minutesAvailable(d, s));
    }
    // before the first sitting nothing is left out
    expect(writtenSubjects(s, '2027-05-01').size).toBe(0);
    // its mock weeks are for its own subjects
    const own = sat([day('a', '2027-05-10', FIRST), day('c', '2027-07-12', rest)]);
    const mocks = planDay('2027-05-01', own).tasks.filter((t) => t.mode === 'mock' || t.mode === 'last100');
    expect(mocks.length).toBeGreaterThan(0);
    for (const t of mocks) expect(FIRST).toContain(t.subject);
  });

  it('a resit without subjects set asks what was not passed', () => {
    const scores = Object.fromEntries(ALL.map((c) => [c, c === '081' || c === '050' ? 60 : 85])) as Record<SubjectCode, number>;
    const s = sat([day('a', '2027-05-10', [], scores), day('b', '2027-08-02')]);
    expect(examSubjects(s, s.exams[1]).subjects).toEqual(['050', '081']);
    const p = planDay('2027-06-15', s);
    expect(p.tasks.length).toBeGreaterThan(0);
    for (const t of p.tasks) expect(['050', '081']).toContain(t.subject);
    // the same with the subjects of the first days set
    const days = sat([
      day('a', '2027-05-10', FIRST, { '081': 60, '010': 90, '050': 80, '090': 80 }),
      day('b', '2027-05-11', rest),
      day('c', '2027-08-02'),
    ]);
    expect(examSubjects(days, days.exams[2]).subjects).toEqual(['081']);
  });

  it('leaves the plan alone once everything is written, and while there is one sitting', () => {
    const s = fixture();
    expect(lbaSittings(s)).toHaveLength(1);
    for (const d of ['2027-05-20', '2027-06-08', '2027-06-20']) expect(writtenSubjects(s, d).size).toBe(d === '2027-06-08' ? 5 : 0);
  });
});

describe('progress tests in blocks', () => {
  const pt = (id: string, name: string, date: string, subjects: SubjectCode[] = []) => ({
    id,
    kind: 'pt' as const,
    name,
    date,
    endDate: date,
    subjects,
    prepDays: 0,
  });

  it('takes days close together as one test and names it', () => {
    const s = fixture((x) => {
      x.exams = [
        pt('a', 'PT 6 Meteorology', '2027-03-08', ['050']),
        pt('b', 'PT 6 Human Performance', '2027-03-09', ['040']),
        pt('c', 'PT6 General Navigation', '2027-03-10', ['061']),
        pt('d', 'PT 7', '2027-03-24', ['062']),
        pt('e', 'Progress test Air Law', '2027-04-12', ['010']),
        pt('f', 'Progress test Ops', '2027-04-14'),
        x.exams.find((e) => e.kind === 'lba')!,
      ];
    });
    const b = ptBlocks(s);
    expect(b.map((x) => [x.name, x.from, x.to, x.days.length])).toEqual([
      ['PT 6', '2027-03-08', '2027-03-10', 3],
      ['PT 7', '2027-03-24', '2027-03-24', 1],
      ['Progress test', '2027-04-12', '2027-04-14', 2],
    ]);
    expect(b[0].subjects).toEqual(['050', '040', '061']);
    expect(b[0].guessed).toBe(false);
    expect(b[2].guessed).toBe(true);
    // the timeline has one mark per test, not per day
    const marks = timeline(s)!.marks.filter((m) => m.kind === 'pt');
    expect(marks.map((m) => [m.name, m.date, m.endDate])).toEqual([
      ['PT 6', '2027-03-08', '2027-03-10'],
      ['PT 7', '2027-03-24', '2027-03-24'],
      ['Progress test', '2027-04-12', '2027-04-14'],
    ]);
  });

  it('falls back to the first name when the names share nothing', () => {
    const s = fixture((x) => {
      x.exams = [pt('a', 'Meteo exam', '2027-03-08', ['050']), pt('b', 'Nav exam', '2027-03-09', ['061'])];
    });
    expect(ptBlocks(s).map((b) => b.name)).toEqual(['Meteo exam']);
  });
});

describe('exam scores', () => {
  const day = (id: string, date: string, subjects: SubjectCode[]) => ({
    id,
    kind: 'pt' as const,
    name: 'PT 6',
    date,
    endDate: date,
    subjects,
    prepDays: 0,
  });
  it('writes each score to the day of its subject and reads them back together', () => {
    const days = [day('a', '2027-03-08', ['050']), day('b', '2027-03-09', ['040'])];
    const out = withScores(days, { '050': 81.4, '040': 70, '061': 90, '010': undefined });
    expect(out[0].scores).toEqual({ '050': 81, '061': 90 });
    expect(out[1].scores).toEqual({ '040': 70 });
    expect(blockScores(out)).toEqual({ '050': 81, '061': 90, '040': 70 });
    // cleared scores leave no empty field behind
    const cleared = withScores(out, {});
    expect(cleared.every((d) => !('scores' in d))).toBe(true);
    expect(withScores(days, { '050': 140 })[0].scores).toEqual({ '050': 100 });
  });
});

describe('weak exam results in the plan', () => {
  const past = (scores: Partial<Record<SubjectCode, number>>, endDate = '2027-01-01') => ({
    id: 'p0',
    kind: 'pt' as const,
    name: 'PT 4',
    date: endDate,
    endDate,
    subjects: Object.keys(scores) as SubjectCode[],
    prepDays: 0,
    scores,
  });

  it('lifts a subject under the pass mark, more the further under, fading but not gone', () => {
    const s = fixture((x) => x.exams.push(past({ '061': 55, '050': 80 })));
    const near = examBoost(s, '061', '2027-01-04')!;
    expect(near.factor).toBeGreaterThan(1.45);
    expect(examBoost(s, '050', '2027-01-04')).toBeNull();
    const later = examBoost(s, '061', '2027-04-01')!.factor;
    expect(later).toBeGreaterThan(1);
    expect(later).toBeLessThan(near.factor);
    const close = fixture((x) => x.exams.push(past({ '061': 72 })));
    expect(examBoost(close, '061', '2027-01-04')!.factor).toBeLessThan(near.factor);
    // a later passing score ends it
    const passed = fixture((x) => x.exams.push(past({ '061': 55 }), { ...past({ '061': 81 }, '2027-01-02'), id: 'p1' }));
    expect(examBoost(passed, '061', '2027-01-04')).toBeNull();
  });

  it('gives the weak subject more of the day and says why', () => {
    const day = '2027-02-16';
    const q = (s: PlannerState, code: SubjectCode) =>
      planDay(day, s)
        .tasks.filter((t) => t.subject === code)
        .reduce((a, t) => a + t.questions, 0);
    // a shorter day: only the two most urgent subjects get new questions
    const short = (x: PlannerState) => (x.settings.dayProfiles = { school: 60, off: 60, study: 60 });
    const base = fixture(short);
    const weak = fixture((x) => {
      short(x);
      x.exams.push(past({ '061': 50 }, '2027-02-10'));
    });
    expect(q(base, '061')).toBe(0);
    expect(q(weak, '061')).toBeGreaterThan(0);
    expect(planDay(day, weak).notes.join(' ')).toContain('GNAV (50 % in PT 4)');
  });
});

describe('today’s plan follows every change', () => {
  it('does not review a topic twice when another time is chosen after a review', () => {
    const review = (topics: string[], questions: number): Task => ({
      id: 't1',
      bank: 'atplq',
      subject: '050',
      mode: 'review',
      topics,
      questions,
      minutes: questions,
      steps: [],
      reason: `Spaced repetition: they come back. ${topics.map((t) => `${t}: 80 % last time, review 1 of 5`).join('; ')}.`,
    });
    const plan = (tasks: Task[]): DayPlan => ({
      date: D0,
      phase: 'course',
      dayType: 'off',
      minutesAvailable: 90,
      tasks,
      notes: [],
      createdAt: '2027-01-05T08:00:00.000Z',
    });
    const s = fixture((x) => {
      x.logs = [
        log({ id: 'r', date: D0, subject: '050', topics: ['050-01', '050-02'], mode: 'review', questions: 20, pct: 80, taskId: 't1' }),
      ];
    });
    const old = plan([review(['050-01', '050-02'], 20)]);
    // the fresh plan puts one of them together with a third topic
    const mixed = refreshPlan(old, s, plan([review(['050-02', '050-03'], 20)])).tasks;
    expect(mixed.map((t) => [t.topics.join(), t.questions])).toEqual([
      ['050-01,050-02', 20],
      ['050-03', 10],
    ]);
    expect(mixed[1].reason).toBe('Spaced repetition: they come back. 050-03: 80 % last time, review 1 of 5.');
    expect(refreshPlan(old, s, plan([review(['050-02'], 10)])).tasks).toHaveLength(1);
  });

  const day = '2027-02-16';

  it('stays the same when nothing changed', () => {
    const s = fixture();
    const old = planDay(day, s);
    expect(refreshPlan(old, s, planDay(day, s))).toBe(old);
  });

  it('takes up a change, keeps the sets done and fits the rest into the time left', () => {
    const s = fixture();
    const old = planDay(day, s);
    expect(old.tasks.length).toBeGreaterThan(1);
    const done = old.tasks[0];
    const withDone: PlannerState = {
      ...s,
      logs: [...s.logs, log({ date: day, taskId: done.id, subject: done.subject, topics: done.topics, questions: done.questions })],
    };
    // a change: GNAV is now finished, so its questions come into the plan
    const changed: PlannerState = { ...withDone, subjectStatus: { ...withDone.subjectStatus, '062': 'finished', '040': 'finished' } };
    const next = refreshPlan(old, changed, planDay(day, changed));
    expect(next).not.toBe(old);
    expect(next.tasks[0]).toEqual(done);
    expect(new Set(next.tasks.map((t) => t.id)).size).toBe(next.tasks.length);
    const total = next.tasks.reduce((a, t) => a + t.minutes, 0);
    expect(total).toBeLessThanOrEqual(next.minutesAvailable + 5);
    // a rest day: nothing open is left, the set done stays
    const rest: PlannerState = { ...changed, settings: { ...changed.settings, restDays: [day] } };
    expect(refreshPlan(next, rest, planDay(day, rest)).tasks).toEqual([done]);
  });

  it('counts practice outside the plan against the day', () => {
    const s = fixture();
    const old = planDay(day, s);
    const extra: PlannerState = {
      ...s,
      logs: [...s.logs, log({ date: day, subject: '081', topics: ['081-01'], questions: 40, minutes: 60 })],
    };
    const next = refreshPlan(old, extra, planDay(day, extra));
    expect(next.tasks.reduce((a, t) => a + t.minutes, 0)).toBeLessThan(old.tasks.reduce((a, t) => a + t.minutes, 0));
    expect(next.notes.join(' ')).toContain('outside the plan');
  });
});

describe('a set already started', () => {
  const day = '2027-02-16';
  const topics = ['050-01', '050-02'];
  const setup = (on: string[]) => {
    const s = fixture((x) => {
      x.subjectStatus['050'] = 'inClass';
      x.exams = x.exams.filter((e) => e.kind === 'lba');
      x.timetable = [{ id: 'm', date: '2027-02-01', kind: 'class', subject: '050', topics }];
      x.logs = [];
    });
    const old = planDay(day, s);
    const set: Task = {
      id: 't9',
      bank: 'atplq',
      subject: '050',
      mode: 'review',
      topics: on,
      questions: 30,
      minutes: 40,
      reason: 'Review',
      steps: ['Test 2 · My progress: Previously unseen questions, the rest (about 5)'],
    };
    old.tasks = [set, ...old.tasks.filter((t) => t.subject !== '050')];
    s.logs = [log({ date: day, taskId: 't9', subject: '050', topics: on, questions: 5, mode: 'review', source: 'extension' })];
    return { s, old, set };
  };
  const untick = (s: PlannerState, topic: string) => ({ ...s, settings: { ...s.settings, ...withHad(s.settings, topic, [], day) } });

  it('stays while its topics are had', () => {
    const { s, old, set } = setup(topics);
    expect(refreshPlan(old, s, planDay(day, s)).tasks[0]).toEqual(set);
  });

  it('drops a topic you untick, and gives test 2 what is left', () => {
    const { s, old } = setup(topics);
    const off = untick(s, '050-02');
    const next = refreshPlan(old, off, planDay(day, off));
    expect(next.tasks[0]).toMatchObject({ id: 't9', topics: ['050-01'], questions: 30 });
    expect(next.tasks[0].steps.join()).toContain('Test 2 · My progress: Previously unseen questions, the rest (about 25)');
    expect(next.tasks.flatMap((t) => t.topics)).not.toContain('050-02');
    expect(refreshPlan(next, off, planDay(day, off))).toBe(next);
  });

  it('ends when none of its topics is had', () => {
    const { s, old } = setup(['050-02']);
    const off = untick(s, '050-02');
    const next = refreshPlan(old, off, planDay(day, off));
    expect(next.tasks[0]).toMatchObject({ id: 't9', questions: 5 });
    expect(next.changes?.removed).toContainEqual({ bank: 'atplq', subject: '050', mode: 'review' });
    expect(refreshPlan(next, off, planDay(day, off))).toBe(next);
  });
});

describe('the note that today’s plan changed', () => {
  const day = '2027-02-16';
  it('names the sets that came in and went, and nothing when only the notes or nothing changed', () => {
    const s = fixture();
    const old = planDay(day, s);
    expect(refreshPlan(old, s, planDay(day, s)).changes).toBeUndefined();
    const changed: PlannerState = { ...s, subjectStatus: { ...s.subjectStatus, '062': 'finished', '040': 'finished' } };
    const next = refreshPlan(old, changed, planDay(day, changed));
    expect(next.changes).toBeDefined();
    const keys = (xs: { subject: string; mode: string }[]) => xs.map((x) => `${x.subject} ${x.mode}`);
    const was = old.tasks.map((t) => `${t.subject} ${t.mode}`);
    const now = next.tasks.map((t) => `${t.subject} ${t.mode}`);
    // a subject can have two sets of a kind on other topics, so count them: what came in less what went is the difference
    const count = (xs: string[], k: string) => xs.filter((x) => x === k).length;
    const [added, removed] = [keys(next.changes!.added), keys(next.changes!.removed)];
    for (const k of new Set([...was, ...now, ...added, ...removed]))
      expect(count(added, k) - count(removed, k), k).toBe(count(now, k) - count(was, k));
    expect(next.changes!.added.length + next.changes!.removed.length).toBeGreaterThan(0);
    // the same data again: no new change, the note stays as it was
    expect(refreshPlan(next, changed, planDay(day, changed))).toBe(next);
  });

  it('leaves out the sets already done', () => {
    const s = fixture();
    const old = planDay(day, s);
    const done = old.tasks[0];
    const withDone: PlannerState = { ...s, logs: [log({ date: day, taskId: done.id, subject: done.subject, topics: done.topics })] };
    const changed: PlannerState = { ...withDone, subjectStatus: { ...withDone.subjectStatus, '062': 'finished' } };
    const next = refreshPlan(old, changed, planDay(day, changed));
    const k = `${done.subject} ${done.mode} ${done.bank}`;
    expect([...(next.changes?.added ?? []), ...(next.changes?.removed ?? [])].map((x) => `${x.subject} ${x.mode} ${x.bank}`)).not.toContain(
      k,
    );
  });
});

describe('focus days', () => {
  const day = addDays(D0, 2);
  const mins = (ts: Task[], f: (t: Task) => boolean) => ts.filter(f).reduce((a, t) => a + t.minutes, 0);

  it('gives the whole day to the chosen subject', () => {
    const s = fixture((x) => (x.settings.focusDays = { [day]: { subject: '061', share: 'all' } }));
    const plan = planDay(day, s);
    expect(plan.tasks.length).toBeGreaterThan(0);
    expect(plan.tasks.every((t) => t.subject === '061')).toBe(true);
    expect(mins(plan.tasks, () => true)).toBeGreaterThan(plan.minutesAvailable * 0.8);
    expect(plan.notes.some((n) => n.startsWith('Focus day: the whole day'))).toBe(true);
  });

  it('gives most of the day to it and keeps the others going with the rest', () => {
    const s = fixture((x) => (x.settings.focusDays = { [day]: { subject: '061', share: 'most' } }));
    const plan = planDay(day, s);
    const focus = mins(plan.tasks, (t) => t.subject === '061');
    const total = mins(plan.tasks, () => true);
    expect(focus / total).toBeGreaterThan(0.55);
    expect(plan.tasks.some((t) => t.subject !== '061')).toBe(true);
    // the subject does not come twice: no second set of the same kind on it
    const keys = plan.tasks.filter((t) => t.subject === '061').map((t) => `${t.mode}|${t.topics.join()}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('takes a subject not taught yet, on all its topics', () => {
    const s = fixture((x) => (x.settings.focusDays = { [day]: { subject: '022', share: 'all' } }));
    const plan = planDay(day, s);
    expect(plan.tasks.length).toBeGreaterThan(0);
    expect(plan.tasks.every((t) => t.subject === '022')).toBe(true);
  });

  it('leaves other days and days without a focus as they were', () => {
    const s = fixture((x) => (x.settings.focusDays = { [day]: { subject: '061', share: 'all' } }));
    const other = planDay(addDays(day, 1), s);
    const plain = planDay(addDays(day, 1), fixture());
    expect(other.tasks.map((t) => [t.subject, t.mode, t.questions])).toEqual(plain.tasks.map((t) => [t.subject, t.mode, t.questions]));
  });
});

describe('the subject offered for a focus day', () => {
  it('is the weakest subject of a progress test that is close, one without a score first', () => {
    // PT5 (050, 010) is 15 days after this date, inside the 21-day window
    const day = addDays(D0, 10);
    const s = fixture((x) => (x.logs = [log({ subject: '050', topics: ['050-09'], pct: 60, date: addDays(D0, 2) })]));
    expect(suggestedFocus(s, day)).toBe('010');
    const t = fixture(
      (x) =>
        (x.logs = [
          log({ subject: '050', pct: 60, date: addDays(D0, 2) }),
          log({ subject: '010', topics: ['010-07'], pct: 90, date: addDays(D0, 3) }),
        ]),
    );
    expect(suggestedFocus(t, day)).toBe('050');
  });

  it('is the weakest scored subject without a close progress test, else the next exam’s first subject', () => {
    const day = addDays(D0, 40);
    const s = fixture(
      (x) =>
        (x.logs = [
          log({ subject: '061', topics: ['061-01'], pct: 55, date: addDays(D0, 30) }),
          log({ subject: '081', topics: ['081-01'], pct: 80, date: addDays(D0, 31) }),
        ]),
    );
    expect(suggestedFocus(s, day)).toBe('061');
    expect(suggestedFocus(fixture(), day)).toBe('010');
  });
});

describe('a day with everything open seen', () => {
  const D = '2027-02-10';
  // every topic of these finished subjects answered completely, a week ago or two
  const allSeen = (codes: SubjectCode[]) =>
    fixture((s) => {
      s.exams = s.exams.filter((e) => e.kind === 'lba');
      s.timetable = [];
      s.subjectStatus = Object.fromEntries(SUBJECTS.map((x) => [x.code, codes.includes(x.code) ? 'finished' : 'notStarted']));
      s.settings.dayMinutes = { [D]: 360 };
      s.settings.learn = { load: false, pace: false, time: false } as never;
      const m = buildModel(s, null);
      s.logs = codes.flatMap((c, i) =>
        SUBJECT[c].topics.map((t) =>
          log({
            id: t.id,
            date: addDays(D, -1 - i),
            subject: c,
            topics: [t.id],
            questions: Math.ceil(m.topics[t.id].total * 1.6),
            pct: 95,
          }),
        ),
      );
    });

  it('fills it with several sets of a normal length, not one endless one', () => {
    const mixed = planDay(D, allSeen(['050', '010', '081'])).tasks.filter((t) => t.mode === 'mixed');
    expect(mixed.length).toBeGreaterThan(1);
    expect(new Set(mixed.map((t) => t.subject)).size).toBe(mixed.length);
    for (const t of mixed) expect(t.questions).toBeLessThanOrEqual(100);
  });

  it('leaves time free instead of asking one subject all day', () => {
    const p = planDay(D, allSeen(['010']));
    const mixed = p.tasks.filter((t) => t.mode === 'mixed');
    expect(mixed).toHaveLength(1);
    expect(mixed[0].questions).toBe(100);
    expect(p.notes.join(' ')).toMatch(/time left is yours/);
  });

  it('never plans a review of only five questions', () => {
    for (let min = 30; min <= 120; min += 5) {
      const s = allSeen(['050', '010', '081']);
      s.logs = s.logs.map((l) => ({ ...l, pct: 60 }));
      s.settings.dayMinutes = { [D]: min };
      for (const t of planDay(D, s).tasks) if (t.mode === 'review') expect(t.questions, `${min} min`).toBeGreaterThanOrEqual(10);
    }
  });
});

describe('exam pace before the mocks', () => {
  const day = '2027-05-03';
  /** Three timed sets in a subject that cover it, at `pace` times the exam's time. */
  const seen = (code: SubjectCode, pace: number): ResultLog[] =>
    [1, 2, 3].map((i) => {
      const n = Math.ceil(subjectTotalOf(fixture(), code, 'atplq').v / 4);
      return {
        id: `${code}${i}`,
        date: `2027-04-0${i}`,
        bank: 'atplq',
        subject: code,
        topics: [],
        mode: 'unseen',
        questions: n,
        pct: 85,
        minutes: Math.round((n * SUBJECT[code].examMinutes * pace) / SUBJECT[code].examQuestions),
        source: 'manual',
      } as ResultLog;
    });
  const state = (...logs: ResultLog[][]) => fixture((s) => void (s.logs = logs.flat()));
  const timed = (s: PlannerState, d = day) => planDay(d, s).tasks.filter((t) => t.timed);

  it('gives one short set against the clock where you are slower than the exam', () => {
    const s = state(seen('081', 1.8), seen('050', 0.7));
    expect(phaseOf(day, s).phase).toBe('sprint');
    const [t, ...more] = timed(s);
    expect(more).toEqual([]);
    expect(t).toMatchObject({ subject: '081', mode: 'mixed', questions: TIMED_QUESTIONS });
    const min = Math.round((TIMED_QUESTIONS * SUBJECT['081'].examMinutes) / SUBJECT['081'].examQuestions);
    expect(t.steps.join()).toContain(`against the clock: ${min} min`);
    expect(t.reason).toContain('Exam pace');
  });
  it('takes turns between the slow subjects', () => {
    const s = state(seen('081', 1.8), seen('050', 1.6));
    expect(new Set([0, 1].map((i) => timed(s, addDays(day, i))[0].subject))).toEqual(new Set(['081', '050']));
  });
  it('is not there during the lessons, when you are quick enough or when learning your pace is off', () => {
    const s = state(seen('081', 1.8));
    expect(timed(s, '2027-04-12')).toEqual([]);
    expect(timed(state(seen('081', 0.9)))).toEqual([]);
    s.settings.learn = { ...s.settings.learn, pace: false };
    expect(timed(s)).toEqual([]);
  });
  it('comes once a day: done, no second one follows in another subject', () => {
    const s = state(seen('081', 1.8), seen('050', 1.6));
    const old = planDay(day, s);
    const t = old.tasks.find((x) => x.timed)!;
    s.plans = { [day]: old };
    s.logs.push({ ...s.logs[0], id: 'x', date: day, subject: t.subject, mode: 'mixed', questions: 20, minutes: 30, taskId: t.id });
    expect(refreshPlan(old, s, planDay(day, s)).tasks.filter((x) => x.timed)).toHaveLength(1);
  });
});
