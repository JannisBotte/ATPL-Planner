import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { Exam, PlannerState, ResultLog } from '../domain/types';
import { testParts } from './clickpath';
import {
  RESTING_DAYS,
  goalProgress,
  wrongTopics,
  TIME_DAYS,
  studyTime,
  courseForecast,
  examReadiness,
  levelOf,
  nextDayPreview,
  restingSubjects,
  ptForecast,
  scoreTrend,
  weakTopics,
  weekSummary,
  lbaForecast,
  weekAdvice,
  daySummary,
  yearReview,
} from './insights';
import { buildModel } from './model';
import { FREETAS_PT_POOLS } from '../domain/freetasPts';
import { SUBJECT } from '../domain/syllabus';
import { forecast } from './planner';

const log = (topic: string, pct: number, questions = 20, extra: Partial<ResultLog> = {}): ResultLog => ({
  id: topic + pct + (extra.mode ?? ''),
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

describe('insights', () => {
  it('grades readiness from coverage, score and mocks', () => {
    expect(levelOf(0, null)).toBe('open');
    expect(levelOf(0.9, 90)).toBe('ready');
    expect(levelOf(0.9, 90, 70)).toBe('behind');
    expect(levelOf(0.6, 80)).toBe('close');
    expect(levelOf(0.3, 95)).toBe('behind');
  });

  it('reads a progress test against the school bank and the LBA against ATPLQ', () => {
    const s: PlannerState = {
      ...defaultState(),
      logs: [log('050-09', 80, 30, { bank: 'freetas' }), log('050-09', 70, 40)],
    };
    const pt: Exam = { id: 'p', kind: 'pt', name: 'PT', date: '2027-02-01', endDate: '2027-02-01', subjects: ['050', '010'], prepDays: 3 };
    const [met, law] = examReadiness(s, pt);
    expect(met.code).toBe('050');
    expect(met.coverage).toBeGreaterThan(0);
    // every question counts the same: 30 at 80 %, 40 at 70 %
    expect(met.score).toBeCloseTo(74.3, 1);
    expect(law).toMatchObject({ code: '010', coverage: 0, score: null, level: 'open' });
    const lba = examReadiness(s, { ...pt, kind: 'lba' })[0];
    expect(lba.mocks).toBeNull();
  });

  it('reads a progress test against the ATPLQ topics you have had until FreeTAS is on', () => {
    const base = defaultState();
    const s: PlannerState = {
      ...base,
      subjectStatus: { '050': 'inClass' },
      logs: [log('050-02', 90, 5000)],
    };
    const pt: Exam = { id: 'p', kind: 'pt', name: 'PT', date: '2027-04-01', endDate: '2027-04-01', subjects: ['050'], prepDays: 3 };
    // no FreeTAS question yet: against FreeTAS that reads as behind, although every topic had is done
    expect(examReadiness(s, pt)[0]).toMatchObject({ coverage: 0, level: 'behind' });
    expect(examReadiness(s, pt, undefined, '2027-02-01')[0]).toMatchObject({ coverage: 1, level: 'ready' });
  });

  it('lists the weakest practised topics, lowest first', () => {
    const s: PlannerState = { ...defaultState(), logs: [log('050-09', 60), log('050-08', 72), log('010-01', 95), log('061-01', 40)] };
    expect(weakTopics(s).map((t) => [t.id, t.score])).toEqual([
      ['061-01', 40],
      ['050-09', 60],
      ['050-08', 72],
    ]);
  });

  it('names the subtopic that pulls a topic down, unless you have not had it', () => {
    const parts = [
      { id: '050-09-01', questions: 10, correct: 9 },
      { id: '050-09-02', questions: 10, correct: 3 },
    ];
    const s: PlannerState = { ...defaultState(), logs: [log('050-09', 60, 20, { parts }), log('050-08', 72)] };
    expect(weakTopics(s).map((t) => t.sub?.id)).toEqual(['050-09-02', undefined]);
    expect(weakTopics(s)[0].sub).toMatchObject({ pct: 30 });
    const unticked: PlannerState = {
      ...s,
      subjectStatus: { '050': 'inClass' },
      settings: { ...s.settings, taughtTopics: { '050-09-01': '2027-01-04' }, notTaught: { '050-09-02': '2027-01-04' } },
    };
    expect(weakTopics(unticked, 5, undefined, '2027-01-05').find((t) => t.id === '050-09')?.sub).toBeUndefined();
  });
});

describe('week summary', () => {
  // Monday 4 Jan 2027 to Sunday 10 Jan; the week before from 28 Dec
  const at = (date: string, pct: number, questions: number, extra: Partial<ResultLog> = {}) =>
    log('050-01', pct, questions, { id: date + pct + questions, date, ...extra });

  it('counts sets, questions, score and days of the week against the week before', () => {
    const s: PlannerState = {
      ...defaultState(),
      logs: [
        at('2027-01-04', 80, 20, { taskId: 't1' }),
        at('2027-01-05', 60, 20),
        at('2027-01-05', 0, 10, { mode: 'preview' }),
        at('2026-12-30', 70, 50),
      ],
    };
    s.plans = {
      '2027-01-04': {
        date: '2027-01-04',
        phase: 'course',
        dayType: 'school',
        minutesAvailable: 60,
        notes: [],
        createdAt: '',
        tasks: [
          { id: 't1', subject: '010', topics: ['010-01'] },
          { id: 't2', subject: '081', topics: ['081-01'] },
        ] as never,
      },
    };
    const w = weekSummary(s, '2027-01-06');
    expect(w).toMatchObject({ from: '2027-01-04', to: '2027-01-06', planned: 2, done: 1, questions: 40, avg: 70, studyDays: 2 });
    // the same days of the week before: Monday to Wednesday
    expect(w.prev).toMatchObject({ from: '2026-12-28', to: '2026-12-30', questions: 50, avg: 70, studyDays: 1 });
    expect(weekSummary(s, '2027-01-04').prev.questions).toBe(0);
  });

  it('counts a streak up to yesterday while today is open, and rest days do not break it', () => {
    const s: PlannerState = { ...defaultState(), logs: ['2027-01-02', '2027-01-04', '2027-01-05'].map((d) => at(d, 80, 10)) };
    expect(weekSummary(s, '2027-01-06').streak).toBe(2);
    s.settings = { ...s.settings, restDays: ['2027-01-03'] };
    expect(weekSummary(s, '2027-01-06').streak).toBe(3);
    expect(weekSummary(s, '2027-01-08').streak).toBe(0);
  });
});

describe('course forecast', () => {
  const base = (): PlannerState => {
    const s = defaultState();
    s.settings = { ...s.settings, planStart: '2027-01-01', courseEnd: '2027-04-30' };
    s.subjectStatus = { '050': 'inClass' };
    s.exams = [{ id: 'l', kind: 'lba', name: 'LBA', date: '2027-06-07', endDate: '2027-06-07', subjects: ['050'], prepDays: 0 }];
    return s;
  };
  const date = '2027-02-01';
  const met = (s: PlannerState) => courseForecast(s, date)!.rows.find((r) => r.subject === '050')!;

  it('needs the questions left spread over the study days before the mock weeks', () => {
    const s = base();
    const f = courseForecast(s, date)!;
    expect(f.deadline).toBe('2027-05-17');
    const r = met(s);
    expect(r.needed).toBe(Math.ceil(r.left / f.days));
    // no practice yet: no pace and no finish date
    expect(r).toMatchObject({ pace: 0, finish: null, status: 'behind' });
    // a subject still to come without practice waits
    expect(courseForecast(s, date)!.rows.find((r) => r.subject === '010')!.status).toBe('later');
  });

  it('is on track at a fast pace and behind at a slow one', () => {
    const fast = base();
    fast.logs = [log('050-01', 80, 1500, { date: '2027-01-25' })];
    expect(met(fast).status).toBe('onTrack');
    expect(met(fast).finish! < '2027-05-17').toBe(true);
    const slow = base();
    slow.logs = [log('050-01', 80, 20, { date: '2027-01-25' })];
    expect(met(slow).status).toBe('behind');
    expect(met(slow).pace).toBeLessThan(met(slow).needed);
    // a few questions left: a pace below the rounded-up need is enough when it ends in time
    const last = base();
    const old = { date: '2027-01-02' };
    const rest = ['02', '03', '04', '05', '06', '07', '08', '09', '10'].map((x) => log(`050-${x}`, 80, 5000, old));
    last.logs = rest;
    last.logs = [...rest, log('050-01', 80, met(last).left - 12, old), log('050-01', 80, 4, { date: '2027-01-25' })];
    expect(met(last)).toMatchObject({ needed: 1, status: 'onTrack' });
    expect(met(last).pace).toBeLessThan(0.95);
    expect(met(last).finish! < '2027-05-17').toBe(true);
    // once the mock weeks have begun there is nothing left to forecast
    expect(courseForecast(base(), '2027-05-20')).toBeNull();
  });
});

describe('score trend', () => {
  it('gives one point a day weighted by questions, the exam scores, and the last week against the one before', () => {
    const s: PlannerState = {
      ...defaultState(),
      logs: [
        log('050-01', 60, 10, { id: 'a', date: '2027-01-20' }),
        log('050-02', 90, 30, { id: 'b', date: '2027-01-20' }),
        log('050-01', 50, 20, { id: 'c', date: '2027-01-12' }),
        log('050-01', 99, 20, { id: 'd', date: '2027-01-15', mode: 'preview' }),
        log('010-01', 99, 20, { id: 'e', date: '2027-01-20' }),
        log('050-01', 10, 20, { id: 'f', date: '2026-10-01' }),
      ],
      exams: [
        {
          id: 'p',
          kind: 'pt',
          name: 'PT 4',
          date: '2027-01-14',
          endDate: '2027-01-14',
          subjects: ['050'],
          prepDays: 0,
          scores: { '050': 68 },
        },
      ],
    };
    const t = scoreTrend(s, '050', '2027-01-21');
    expect(t.points).toEqual([
      { date: '2027-01-12', pct: 50, questions: 20 },
      { date: '2027-01-20', pct: 83, questions: 40 },
    ]);
    expect(t.exams).toEqual([{ date: '2027-01-14', pct: 68, name: 'PT 4' }]);
    expect(t.last7).toBe(83);
    expect(t.prev7).toBe(50);
  });
});

describe('progress test forecast', () => {
  const base = (): PlannerState => {
    const s = defaultState();
    s.settings = {
      ...s.settings,
      planStart: '2027-01-01',
      courseEnd: '2027-04-30',
      questionTotals: { atplq: {}, freetas: { '050': 300 } },
    };
    s.subjectStatus = { '050': 'inClass' };
    s.exams = [{ id: 'l', kind: 'lba', name: 'LBA', date: '2027-06-07', endDate: '2027-06-07', subjects: ['050'], prepDays: 0 }];
    return s;
  };
  const date = '2027-02-01';
  const test = { from: '2027-02-22', subjects: ['050' as const] };
  const ft = (s: PlannerState) => ptForecast(s, date, test)!.rows[0];

  it('counts the FreeTAS questions of its subjects to the first day of the test', () => {
    const f = ptForecast(base(), date, test)!;
    expect(f.deadline).toBe('2027-02-22');
    expect(f.rows.map((r) => r.subject)).toEqual(['050']);
    expect(ft(base()).total).toBeGreaterThan(0);
    expect(ft(base()).needed).toBe(Math.ceil(ft(base()).left / f.days));
    expect(ptForecast(base(), '2027-02-22', test)).toBeNull();
  });

  it('measures a test the exports had against its own questions', () => {
    const f = ptForecast(base(), date, { ...test, name: 'PT 3' })!;
    const own = Object.entries(FREETAS_PT_POOLS.PT3)
      .filter(([id]) => id.startsWith('050'))
      .reduce((a, [, n]) => a + n, 0);
    expect(f.rows[0]).toMatchObject({ subject: '050', total: own, left: own, seen: 0 });
  });

  it('is on track at a fast FreeTAS pace and behind at a slow one', () => {
    const fast = base();
    fast.logs = [log('050-01', 80, 400, { bank: 'freetas', date: '2027-01-25' })];
    expect(ft(fast).status).not.toBe('behind');
    const slow = base();
    slow.logs = [log('050-01', 80, 5, { bank: 'freetas', date: '2027-01-25' })];
    expect(ft(slow).status).toBe('behind');
  });
});

describe('the next day', () => {
  const base = () => {
    const s = defaultState();
    s.settings.planStart = '2027-01-04';
    s.settings.courseEnd = '2027-04-30';
    s.subjectStatus = { '050': 'finished', '061': 'finished' };
    s.timetable = [
      { id: 'b', date: '2027-01-05', kind: 'class', subject: '061', title: 'GNAV 4', start: '13:00', end: '16:00' },
      { id: 'a', date: '2027-01-05', kind: 'class', subject: '050', title: 'MET 7', start: '08:30', end: '12:00' },
      { id: 'c', date: '2027-01-06', kind: 'class', subject: '050', title: 'MET 8' },
    ];
    s.exams = [{ id: 'p', kind: 'pt', name: 'PT 2', date: '2027-01-05', endDate: '2027-01-06', subjects: ['050'], prepDays: 0 }];
    return s;
  };

  it('shows the plan of tomorrow with its lessons in order and its exams', () => {
    const s = base();
    const p = nextDayPreview(s, '2027-01-04');
    expect(p.date).toBe('2027-01-05');
    expect(p.plan.tasks).toEqual(forecast(s, '2027-01-04', 2)[1].plan.tasks);
    expect(p.minutes).toBe(p.plan.tasks.reduce((a, t) => a + t.minutes, 0));
    expect(p.lessons.map((e) => e.id)).toEqual(['a', 'b']);
    expect(p.exams.map((e) => e.id)).toEqual(['p']);
    expect(p.rest).toBe(false);
    // the second day of a two-day test counts too
    expect(nextDayPreview(s, '2027-01-05').exams.map((e) => e.id)).toEqual(['p']);
  });

  it('marks a rest day, which has no sets', () => {
    const s = base();
    s.settings.restDays = ['2027-01-05'];
    const p = nextDayPreview(s, '2027-01-04');
    expect(p.rest).toBe(true);
    expect(p.plan.tasks).toEqual([]);
    expect(p.minutes).toBe(0);
  });
});

describe('resting subjects', () => {
  const date = '2027-02-01';
  const base = () => {
    const s = defaultState();
    s.subjectStatus = { '050': 'finished', '061': 'finished', '062': 'finished', '010': 'inClass' };
    s.logs = [
      log('050-07', 60, 20, { date: '2027-01-10' }),
      log('050-09', 90, 20, { date: '2027-01-11', id: 'm2' }),
      log('061-02', 80, 20, { date: '2027-01-02' }),
      log('062-01', 80, 20, { date: '2027-01-28' }),
      log('010-05', 80, 20, { date: '2027-01-01' }),
    ];
    return s;
  };

  it('lists finished subjects not practised for two weeks, the longest rest first', () => {
    const r = restingSubjects(base(), date);
    expect(r.map((x) => [x.subject, x.days])).toEqual([
      ['061', 30],
      ['050', 21],
    ]);
    expect(r[1].last).toBe('2027-01-11');
  });

  it('suggests a short ATPLQ review of the weakest topics, with its steps', () => {
    const met = restingSubjects(base(), date).find((x) => x.subject === '050')!;
    expect(met.set).toMatchObject({ bank: 'atplq', mode: 'review', subject: '050', questions: 20 });
    expect(met.set.topics).toEqual(['050-07', '050-09']);
    expect(met.set.minutes).toBeGreaterThan(0);
    expect(met.set.steps[0]).toMatch(/ATPLQ/);
  });

  it('is made of the tests the topics need, like a planned review', () => {
    const s = base();
    s.settings = { ...s.settings, autoBookmark: true };
    s.openQuestions = { '050-07': { n: 9, again: '2027-01-20', last: '2027-01-11' } };
    const met = restingSubjects(s, date).find((x) => x.subject === '050')!;
    expect(met.set.mix?.due).toBe(9);
    expect(testParts(met.set)[0]).toMatchObject({ part: 0, n: 9 });
    expect(met.set.steps.join(' ')).toMatch(/Test 1/);
  });

  it('leaves out subjects in today’s plan, practised lately, in class or never practised', () => {
    const s = base();
    expect(restingSubjects(s, date, ['061']).map((x) => x.subject)).toEqual(['050']);
    expect(restingSubjects(s, '2027-01-20').map((x) => x.subject)).toEqual(['061']);
    // a lesson preview is not practice
    s.logs.push(log('061-03', 0, 10, { date: '2027-01-30', mode: 'preview' }));
    expect(restingSubjects(s, date).map((x) => x.subject)).toContain('061');
    expect(RESTING_DAYS).toBe(14);
  });
});

describe('study time', () => {
  // 2027-01-06 is a Wednesday
  const date = '2027-01-06';
  const base = () => {
    const s = defaultState();
    s.logs = [
      log('050-07', 80, 20, { date: '2027-01-04', minutes: 30 }),
      log('050-08', 80, 20, { date: '2027-01-04', minutes: 15, id: 'b' }),
      log('061-02', 80, 40, { date: '2027-01-06' }),
      log('050-07', 80, 20, { date: '2026-12-29', minutes: 25, id: 'c' }),
      log('050-07', 0, 30, { date: '2027-01-05', mode: 'preview', minutes: 20, id: 'p' }),
    ];
    s.settings.restDays = ['2027-01-05'];
    return s;
  };

  it('adds up the minutes per day, entered or estimated, without previews', () => {
    const t = studyTime(base(), date);
    expect(t.days).toHaveLength(TIME_DAYS);
    expect(t.days.at(-1)!.date).toBe(date);
    const mon = t.days.find((d) => d.date === '2027-01-04')!;
    expect(mon).toMatchObject({ minutes: 45, timed: 45, planned: null });
    expect(t.days.find((d) => d.date === '2027-01-05')).toMatchObject({ minutes: 0, planned: 0 });
    const wed = t.days.at(-1)!;
    expect(wed.minutes).toBeGreaterThan(0);
    expect(wed.timed).toBe(0);
  });

  it('compares the week so far with the same days before, and averages the days studied', () => {
    const t = studyTime(base(), date);
    const wed = t.days.at(-1)!.minutes;
    expect(t.week).toBe(45 + wed);
    expect(t.prevWeek).toBe(25);
    expect(t.perStudyDay).toBe(Math.round((45 + wed + 25) / 3));
    expect(t.timedShare).toBeCloseTo(70 / (70 + wed));
  });

  it('shows the planned minutes of days with a plan', () => {
    const s = base();
    s.plans['2027-01-04'] = {
      date: '2027-01-04',
      phase: 'course',
      dayType: 'study',
      minutesAvailable: 120,
      tasks: [{ minutes: 50 }, { minutes: 40 }] as never,
      notes: [],
      createdAt: '',
    };
    expect(studyTime(s, date).days.find((d) => d.date === '2027-01-04')!.planned).toBe(90);
    expect(studyTime(defaultState(), date).perStudyDay).toBeNull();
  });
});

describe('weekly goal', () => {
  // 2027-01-06 is a Wednesday
  const base = (kind: 'minutes' | 'questions', value: number) => {
    const s = defaultState();
    s.settings.weeklyGoal = { kind, value };
    s.logs = [
      log('050-07', 80, 50, { date: '2027-01-04', minutes: 60 }),
      log('050-08', 80, 30, { date: '2027-01-05', minutes: 30, id: 'b' }),
      log('050-07', 80, 99, { date: '2027-01-03', minutes: 99, id: 'sunday' }),
      log('050-07', 0, 99, { date: '2027-01-06', mode: 'preview', minutes: 99, id: 'p' }),
    ];
    return s;
  };

  it('counts the week from Monday, without previews, and what is left per day', () => {
    const g = goalProgress(base('minutes', 600), '2027-01-06')!;
    expect(g).toMatchObject({ kind: 'minutes', value: 600, done: 90, left: 510, daysLeft: 5, perDay: 102 });
    // two of seven days are over: 600 × 2/7 ≈ 171 would be on pace
    expect(g.onPace).toBe(false);
    const q = goalProgress(base('questions', 200), '2027-01-06')!;
    expect(q).toMatchObject({ done: 80, left: 120, perDay: 24, onPace: true });
  });

  it('leaves rest days out and has nothing more to ask once reached', () => {
    const s = base('questions', 70);
    s.settings.restDays = ['2027-01-09', '2027-01-10'];
    const g = goalProgress(s, '2027-01-06')!;
    expect(g).toMatchObject({ done: 80, left: 0, daysLeft: 3, perDay: null, onPace: true });
    expect(goalProgress(defaultState(), '2027-01-06')).toBeNull();
  });
});

describe('wrong answers by topic', () => {
  const base = () => {
    const s = defaultState();
    s.logs = [
      log('050-07', 50, 40, { date: '2027-01-04' }), // about 20 wrong
      log('061-02', 80, 40, { date: '2027-01-04', id: 'g' }), // about 8 wrong
      log('062-01', 90, 20, { date: '2027-01-04', id: 'r' }), // 2: too few
      log('033-01', 60, 30, { date: '2027-01-04', id: 'f', bank: 'freetas' }), // 12 in FreeTAS
    ];
    return s;
  };

  it('lists topics with open wrong answers in both banks, most first', () => {
    const w = wrongTopics(base(), '2027-01-05');
    expect(w.map((x) => [x.id, x.bank, x.wrong, x.source])).toEqual([
      ['050-07', 'atplq', 20, 'estimate'],
      ['033-01', 'freetas', 12, 'estimate'],
      ['061-02', 'atplq', 8, 'estimate'],
    ]);
  });

  it('takes the bank’s own count where it is known, and offers a wrong-answers set', () => {
    const s = base();
    s.bankStats.atplq['062-01'] = { total: 100, seen: 50, wrongOpen: 55, updatedAt: '2027-01-04T10:00:00Z' };
    const [top] = wrongTopics(s, '2027-01-05');
    expect(top).toMatchObject({ id: '062-01', wrong: 55, source: 'bank' });
    expect(top.set).toMatchObject({ bank: 'atplq', mode: 'wrong', topics: ['062-01'], questions: 40 });
    expect(top.set.steps.join(' ')).toMatch(/062-01/);
  });

  it('leaves FreeTAS out once the last progress test is over, and subjects the LBA has asked', () => {
    const s = base();
    const exam = (kind: 'pt' | 'lba', date: string, subjects: ('050' | '061')[]) => ({ id: date, kind, name: kind, date, endDate: date, subjects, prepDays: 0 }); // prettier-ignore
    s.exams = [exam('pt', '2027-01-06', ['061'])];
    const ids = (d: string) => wrongTopics(s, d).map((x) => x.id);
    expect(ids('2027-01-06')).toContain('033-01');
    // lessons go on: another test may come
    expect(ids('2027-01-07')).toContain('033-01');
    s.exams = [...s.exams, exam('lba', '2027-01-08', ['050']), exam('lba', '2027-01-09', ['061'])];
    expect(ids('2027-01-06')).toContain('033-01');
    expect(ids('2027-01-07')).toEqual(['050-07', '061-02']);
    expect(ids('2027-01-09')).toEqual(['061-02']);
  });

  it('counts a wrong-answers set as fixing what it got right', () => {
    const s = base();
    s.logs.push(log('050-07', 100, 20, { date: '2027-01-05', mode: 'wrong', id: 'fix' }));
    expect(wrongTopics(s, '2027-01-05').find((x) => x.id === '050-07')).toBeUndefined();
  });
});

describe('LBA forecast', () => {
  const ready = (pct: number, seenShare: number) => {
    const m = buildModel(defaultState(), null, 'atplq');
    for (const t of Object.values(m.topics))
      if (t.subject === '010') {
        t.seen = t.total * seenShare;
        t.score = pct;
      }
    m.subjects['010'].score = pct;
    return m;
  };

  it('has no estimate without results', () => {
    expect(lbaForecast(defaultState(), ['010'])[0]).toMatchObject({ est: null, outlook: 'open', gain: null });
  });

  it('gives your level when you have seen the whole bank, with a narrow range', () => {
    const [e] = lbaForecast(defaultState(), ['010'], ready(90, 1));
    expect(e.est).toBe(90);
    expect(e.coverage).toBeCloseTo(1);
    expect(e.high - e.low).toBeLessThanOrEqual(12);
    expect(e.outlook).toBe('pass');
    expect(e.gain).toBeNull();
  });

  it('counts unseen questions lower and widens the range', () => {
    const [e] = lbaForecast(defaultState(), ['010'], ready(80, 0.5));
    // half seen at 80, half at 25 + 0.6 * (80 - 25) = 58
    expect(e.est).toBe(69);
    expect(e.outlook).toBe('risk');
    expect(e.high - e.low).toBeGreaterThan(20);
    expect(e.gain).not.toBeNull();
  });

  it('counts them by how your sets on new questions went, once there are some', () => {
    const m = ready(80, 0.5);
    for (const t of SUBJECT['010'].topics) m.topics[t.id].fresh = { questions: 60, pct: 76 };
    const [e] = lbaForecast(defaultState(), ['010'], m);
    // the unseen half near 73 instead of the assumed 58
    expect(e.est!).toBeGreaterThanOrEqual(75);
    expect(e.est!).toBeLessThan(78);
    // bad at new questions: no better than assumed
    for (const t of SUBJECT['010'].topics) m.topics[t.id].fresh = { questions: 60, pct: 45 };
    expect(lbaForecast(defaultState(), ['010'], m)[0].est!).toBeLessThan(69);
    // only this bank's sets on new questions count, the recent ones more
    const logs = [
      log('010-01', 40, 80),
      log('010-01', 80, 80, { id: 'b', date: '2027-01-08' }),
      log('010-01', 95, 80, { id: 'c', mode: 'review' }),
    ];
    const f = buildModel({ ...defaultState(), logs }, null, 'atplq').topics['010-01'].fresh!;
    expect(f.pct).toBeGreaterThan(65);
    expect(f.pct).toBeLessThan(80);
    expect(buildModel({ ...defaultState(), logs }, null, 'freetas').topics['010-01'].fresh).toBeUndefined();
  });

  it('says it is too early rather than at risk while little is seen and that little goes well', () => {
    expect(lbaForecast(defaultState(), ['010'], ready(88, 0.08))[0].outlook).toBe('early');
    expect(lbaForecast(defaultState(), ['010'], ready(60, 0.08))[0].outlook).toBe('risk');
    expect(lbaForecast(defaultState(), ['010'], ready(80, 0.45))[0].outlook).toBe('risk');
  });

  it('lets mocks pull the estimate, two of them more than one', () => {
    const m = ready(90, 1);
    m.subjects['010'].mocks = [{ date: '2027-01-02', pct: 72 }];
    expect(lbaForecast(defaultState(), ['010'], m)[0].est).toBe(81);
    m.subjects['010'].mocks.push({ date: '2027-01-03', pct: 72 });
    const [e] = lbaForecast(defaultState(), ['010'], m);
    // 0.3 * 90 + 0.7 * 72 = 77.4: passes, but the low end of the range does not
    expect(e.est).toBe(77);
    expect(e.mocks).toBe(72);
    expect(e.outlook).toBe('close');
  });

  it('names the topic with the most to gain', () => {
    const m = ready(90, 1);
    const [weak, other] = SUBJECT['010'].topics.slice().sort((a, b) => b.weight - a.weight);
    m.topics[weak.id].score = 50;
    m.topics[other.id].score = 70;
    const [e] = lbaForecast(defaultState(), ['010'], m);
    expect(e.gain?.topic).toBe(weak.id);
    expect(e.gain!.points).toBeGreaterThanOrEqual(1);
    expect(e.est!).toBeLessThan(90);
  });
});

describe('week check-in', () => {
  const SUN = '2027-01-10';
  const ready = (pct: number, seenShare: number) => {
    const m = buildModel(defaultState(), null, 'atplq');
    for (const t of Object.values(m.topics)) {
      t.seen = t.total * (t.subject === '010' ? seenShare : 1);
      t.score = t.subject === '010' ? pct : 90;
    }
    for (const c of Object.keys(m.subjects)) m.subjects[c as '010'].score = c === '010' ? pct : 90;
    return m;
  };

  it('names a subject at risk in the LBA, with the topic that gains most', () => {
    const s: PlannerState = { ...defaultState(), subjectStatus: { '010': 'finished' } };
    const [a] = weekAdvice(s, SUN, ready(80, 0.5));
    expect(a.text).toContain('LAW: LBA estimate 69 %');
    expect(a.text).toContain('gains the most');
    expect(a.link).toBe('/subjects');
    // no topic is named that you have not had yet
    expect(weekAdvice(defaultState(), SUN, ready(80, 0.5))[0].text).not.toContain('gains the most');
    // with little seen yet, a low estimate is no news
    expect(weekAdvice(defaultState(), SUN, ready(80, 0.2)).some((x) => x.text.includes('LBA estimate'))).toBe(false);
  });

  it('says when most planned questions of the week stayed open, and nothing when all is well', () => {
    const s = defaultState();
    const days = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'];
    s.plans = Object.fromEntries(
      days.map((d) => [
        d,
        {
          date: d,
          phase: 'course',
          dayType: 'school',
          minutesAvailable: 120,
          createdAt: '',
          notes: [],
          tasks: [1, 2].map((i) => ({
            id: 't' + i,
            bank: 'atplq',
            subject: '050',
            mode: 'unseen',
            topics: [],
            questions: 20,
            minutes: 30,
            reason: '',
            steps: [],
          })),
        },
      ]),
    ) as PlannerState['plans'];
    s.logs = [
      log('050-01', 80, 20, { date: '2027-01-04', taskId: 't1' }),
      log('050-01', 80, 20, { id: 'b', date: '2027-01-05', taskId: 't1' }),
    ];
    const advice = weekAdvice(s, SUN, ready(90, 1));
    expect(advice.map((a) => a.text)).toEqual([
      '40 of 200 planned questions done this week. If the plan is too full, set the time you really have per day under Settings; the planner also learns it per weekday.',
    ]);
    expect(weekAdvice(defaultState(), SUN, ready(90, 1))).toEqual([]);
    // results without their set count too
    s.logs.push(log('050-02', 80, 100, { id: 'c', date: '2027-01-06' }));
    expect(weekAdvice(s, SUN, ready(90, 1))).toEqual([]);
  });

  it('asks for more time a day only where a day can hold it', () => {
    const at = (lba: string) => {
      const s = defaultState();
      s.subjectStatus = { '050': 'finished' };
      s.exams = [{ id: 'l', kind: 'lba', name: 'LBA', date: lba, endDate: lba, subjects: ['050'], prepDays: 0 }];
      s.logs = [log('050-01', 80, 20, { date: '2027-01-04' }), log('050-01', 80, 20, { id: 'b', date: '2027-01-05' })];
      return weekAdvice(s, SUN).find((a) => a.text.includes('is behind for the mock weeks'))!;
    };
    expect(at('2027-02-20').text).toContain('More than a day holds');
    expect(at('2027-04-10').text).toMatch(/About .* more a day closes it/);
    expect(at('2027-04-10').link).toBe('/subjects');
  });
});

describe('the day in figures', () => {
  it('sums today by subject and compares it with your usual study day', () => {
    const s = { ...defaultState() };
    s.logs = [
      log('050-01', 80, 20, { id: 'a', date: '2027-01-05', minutes: 25 }),
      log('050-02', 60, 20, { id: 'b', date: '2027-01-05' }),
      log('010-01', 90, 10, { id: 'c', date: '2027-01-05', minutes: 10 }),
      log('010-02', 50, 10, { id: 'd', date: '2027-01-05', mode: 'preview' }),
      log('050-01', 70, 40, { id: 'e', date: '2027-01-03' }),
      log('050-01', 50, 20, { id: 'f', date: '2027-01-04' }),
    ];
    const d = daySummary(s, '2027-01-05');
    expect(d.questions).toBe(50);
    expect(d.avg).toBe(74);
    expect(d.minutesEstimated).toBe(true);
    expect(d.minutes).toBeGreaterThan(35);
    expect(d.bySubject).toEqual([
      { subject: '050', questions: 40, avg: 70 },
      { subject: '010', questions: 10, avg: 90 },
    ]);
    expect(d.usual).toEqual({ questions: 30, avg: 63, days: 2 });
    expect(daySummary(s, '2027-01-06').questions).toBe(0);
  });
});

describe('the year in figures', () => {
  it('sums a year, finds the longest run, the main subject and the biggest day', () => {
    const s = { ...defaultState() };
    s.settings = { ...s.settings, restDays: ['2026-03-03'] };
    s.logs = [
      log('050-01', 80, 20, { id: 'a', date: '2026-03-01', minutes: 20 }),
      log('050-02', 60, 30, { id: 'b', date: '2026-03-02', minutes: 30 }),
      // 3 March is a rest day: the run goes on
      log('010-01', 90, 10, { id: 'c', date: '2026-03-04', minutes: 10 }),
      log('010-02', 70, 40, { id: 'd', date: '2026-03-10', minutes: 40 }),
      log('010-02', 50, 99, { id: 'e', date: '2026-03-10', mode: 'preview' }),
      log('050-01', 50, 50, { id: 'f', date: '2025-12-30' }),
    ];
    const y = yearReview(s, 2026)!;
    expect(y.from).toBe('2026-03-01');
    expect(y.questions).toBe(100);
    expect(y.minutes).toBe(100);
    expect(y.avg).toBe(71);
    expect(y.studyDays).toBe(4);
    expect(y.longestStreak).toBe(3);
    expect(y.topSubject).toEqual({ subject: '010', questions: 50 });
    expect(y.bestDay).toEqual({ date: '2026-03-10', questions: 40 });
    expect(yearReview(s, 2024)).toBeNull();
    // a day a joker made up for does not end it, as on Today; the days of the year before do not count
    const days = [...Array(9)].map((_, i) => `2026-04-0${i + 1}`).filter((d) => d !== '2026-04-08');
    s.logs = ['2025-12-31', '2026-01-01', ...days].map((date, i) => log('050-01', 80, 10, { id: `j${i}`, date }));
    expect(yearReview(s, 2026)!.longestStreak).toBe(8);
    expect(yearReview(s, 2025)!.longestStreak).toBe(1);
  });
});
