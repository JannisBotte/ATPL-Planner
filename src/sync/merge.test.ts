import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { PlannerState, ResultLog } from '../domain/types';
import { mergeStates, sameData, stampChanges } from './merge';

const T = (h: number) => `2027-01-10T${String(h).padStart(2, '0')}:00:00.000Z`;
const log = (id: string, date = '2027-01-10'): ResultLog => ({
  id,
  date,
  bank: 'atplq',
  subject: '050',
  topics: [],
  mode: 'unseen',
  questions: 10,
  source: 'manual',
});

/** A device's copy after changing some parts at a time. */
function device(base: PlannerState, at: string, patch: Partial<PlannerState>): PlannerState {
  return { ...base, ...patch, updatedAt: at, changed: stampChanges(base, patch, at) };
}

describe('sync merge', () => {
  const start = { ...defaultState(), updatedAt: T(1) };

  it('keeps lesson topics set on one device when the other has a newer timetable', () => {
    const entry = {
      id: 't',
      date: '2027-01-10',
      start: '08:30',
      kind: 'class' as const,
      subject: '040' as const,
      title: 'HPL',
      topics: [],
    };
    const base = { ...start, timetable: [entry] };
    const set = { ...entry, topics: ['040-02'] };
    const laptop = device(base, T(2), {
      timetable: [set],
      lessonTopics: { '2027-01-10|08:30|hpl': { topics: ['040-02'], at: T(2) } },
    });
    // the iPad read the school calendar later, from its own copy without the topics
    const ipad = device(base, T(3), { timetable: [{ ...entry, id: 't2' }] });
    for (const m of [mergeStates(laptop, ipad), mergeStates(ipad, laptop)]) {
      expect(m.timetable[0].id).toBe('t2');
      expect(m.timetable[0].topics).toEqual(['040-02']);
      expect(m.lessonTopics).toEqual(laptop.lessonTopics);
    }
  });

  it('keeps the newest change of each setting, not the whole copy changed last', () => {
    const laptop = device(start, T(2), { settings: { ...start.settings, name: 'Jo' } });
    const ipad = device(start, T(3), { settings: { ...start.settings, mockDays: 28 } });
    const m = mergeStates(laptop, ipad);
    expect(m.settings.name).toBe('Jo');
    expect(m.settings.mockDays).toBe(28);
    expect(mergeStates(ipad, laptop).settings).toEqual(m.settings);
  });

  it('does not let a new device with default settings overwrite the real ones', () => {
    const laptop = device(start, T(2), {
      settings: { ...start.settings, name: 'Jo', review: { preset: 'intense' } },
      exams: [{ id: 'e', kind: 'pt', name: 'PT1', date: '2027-02-01', endDate: '2027-02-01', subjects: ['050'], prepDays: 3 }],
    });
    // a fresh device: never changed anything, but fixed today's plan a moment ago
    const fresh = defaultState();
    const opened = device(fresh, T(9), { plans: {} });
    const m = mergeStates(opened, laptop);
    expect(m.settings.name).toBe('Jo');
    expect(m.settings.review).toEqual({ preset: 'intense' });
    expect(m.exams).toHaveLength(1);
  });

  it('takes subject status, exams and timetable from the copy that changed them last', () => {
    const a = device(start, T(2), { subjectStatus: { '050': 'finished' } });
    const b = device(start, T(3), { subjectStatus: { '061': 'inClass' } });
    expect(mergeStates(a, b).subjectStatus).toEqual({ '050': 'finished', '061': 'inClass' });
  });

  it('keeps results from both, drops deleted ones and keeps the plan fixed first unless one was rebuilt', () => {
    const plan = (createdAt: string) => ({
      date: '2027-01-10',
      phase: 'course' as const,
      dayType: 'school' as const,
      minutesAvailable: 60,
      tasks: [],
      notes: [],
      createdAt,
    });
    const a = device(start, T(2), { logs: [log('a1'), log('x')], plans: { '2027-01-10': plan(T(2)) } });
    const b = device(start, T(3), { logs: [log('b1')], deletedLogs: ['x'], plans: { '2027-01-10': plan(T(3)) } });
    const m = mergeStates(a, b);
    expect(m.logs.map((l) => l.id)).toEqual(['a1', 'b1']);
    expect(m.plans['2027-01-10'].createdAt).toBe(T(2));
    const rebuilt = { ...b, changed: { ...b.changed, 'plan.2027-01-10': T(3) } };
    expect(mergeStates(a, rebuilt).plans['2027-01-10'].createdAt).toBe(T(3));
  });

  it('keeps a result changed by hand when the other device, not synced yet, changed something else later', () => {
    const base = { ...start, logs: [log('x')] };
    const pad = device(base, T(2), { logs: [{ ...log('x'), questions: 25, edited: T(2) }] });
    const laptop = device(base, T(3), { settings: { ...start.settings, name: 'Jo' } });
    for (const m of [mergeStates(pad, laptop), mergeStates(laptop, pad)]) {
      expect(m.logs.map((l) => l.questions)).toEqual([25]);
      expect(m.settings.name).toBe('Jo');
    }
    // changed on both: the later change
    const again = device(base, T(4), { logs: [{ ...log('x'), questions: 30, edited: T(4) }] });
    for (const m of [mergeStates(pad, again), mergeStates(again, pad)]) expect(m.logs.map((l) => l.questions)).toEqual([30]);
    // a deleted one stays deleted
    const gone = device(base, T(3), { logs: [], deletedLogs: ['x'] });
    expect(mergeStates(pad, gone).logs).toEqual([]);
  });

  it('settles: merging the result again changes nothing', () => {
    const a = device(start, T(2), { settings: { ...start.settings, name: 'Jo' }, logs: [log('a1')] });
    const b = device(start, T(3), { settings: { ...start.settings, mockDays: 28 }, logs: [log('b1')] });
    const m = mergeStates(a, b);
    expect(sameData(mergeStates(m, b), m)).toBe(true);
    expect(sameData(mergeStates(b, m), m)).toBe(true);
    expect(sameData(mergeStates(m, m), m)).toBe(true);
  });

  it('behaves as before for copies saved before parts were stamped', () => {
    const old1 = { ...start, updatedAt: T(2), settings: { ...start.settings, name: 'Old' } };
    const old2 = { ...start, updatedAt: T(4), settings: { ...start.settings, name: 'Newer' } };
    expect(mergeStates(old1, old2).settings.name).toBe('Newer');
  });
});

describe('parts with entries of their own', () => {
  const start = { ...defaultState(), updatedAt: T(1) };
  const set = (s: PlannerState, at: string, patch: Partial<PlannerState['settings']>) =>
    device(s, at, { settings: { ...s.settings, ...patch } });
  const both = (a: PlannerState, b: PlannerState) => [mergeStates(a, b), mergeStates(b, a)];

  it('keeps a topic ticked on one device and another one on the other', () => {
    const base = set(start, T(2), { taughtTopics: { '050-01': '2027-01-02' } });
    const ipad = set(base, T(3), { taughtTopics: { ...base.settings.taughtTopics, '050-02': '2027-01-10' }, restDays: ['2027-01-20'] });
    const laptop = set(base, T(4), { taughtTopics: { ...base.settings.taughtTopics, '061-01': '2027-01-10' }, restDays: ['2027-01-24'] });
    for (const m of both(ipad, laptop)) {
      expect(Object.keys(m.settings.taughtTopics!).sort()).toEqual(['050-01', '050-02', '061-01']);
      expect([...m.settings.restDays].sort()).toEqual(['2027-01-20', '2027-01-24']);
    }
  });

  it('keeps an entry taken out on one device out, and the later change of the same one', () => {
    const base = set(start, T(2), { dayMinutes: { '2027-01-12': 60, '2027-01-13': 90 } });
    const ipad = set(base, T(3), { dayMinutes: { '2027-01-13': 30 } });
    const laptop = set(base, T(4), { dayMinutes: { '2027-01-12': 60, '2027-01-13': 120, '2027-01-14': 45 } });
    for (const m of both(ipad, laptop)) expect(m.settings.dayMinutes).toEqual({ '2027-01-13': 120, '2027-01-14': 45 });
  });

  it('keeps a flight wish, a learning switch and a study time changed on different devices', () => {
    const ipad = set(start, T(3), {
      motivation: { requests: [{ to: 'KJFK', at: 3, full: 2 }] },
      learn: { pace: false },
      dayProfiles: { ...start.settings.dayProfiles, school: 60 },
    });
    const laptop = set(start, T(4), {
      motivation: { why: 'My own cockpit' },
      learn: { memory: false },
      dayProfiles: { ...start.settings.dayProfiles, off: 90 },
    });
    for (const m of both(ipad, laptop)) {
      expect(m.settings.motivation).toEqual({ why: 'My own cockpit', requests: [{ to: 'KJFK', at: 3, full: 2 }] });
      expect(m.settings.learn).toEqual({ pace: false, memory: false });
      expect(m.settings.dayProfiles).toEqual({ ...start.settings.dayProfiles, school: 60, off: 90 });
    }
  });

  it('keeps the destinations, missions and exam-ready days of both devices', () => {
    const ipad = set(start, T(3), {
      flights: { '2027-01-12': 'LPPT' },
      ready: { '010': '2027-01-12' },
      missions: { '2027-01-04': '2027-01-09' },
    });
    const laptop = set(start, T(4), { missions: { '2027-01-11': '2027-01-13' }, flights: { '2027-01-12': 'ENGM', '2027-01-13': 'EFHK' } });
    for (const m of both(ipad, laptop)) {
      expect(m.settings.flights).toEqual({ '2027-01-12': 'ENGM', '2027-01-13': 'EFHK' });
      expect(m.settings.ready).toEqual({ '010': '2027-01-12' });
      expect(m.settings.missions).toEqual({ '2027-01-04': '2027-01-09', '2027-01-11': '2027-01-13' });
    }
  });

  it('keeps an exam added on one device and a score entered on the other', () => {
    const exam = (id: string, date: string) =>
      ({ id, kind: 'pt', name: id, date, endDate: date, prepDays: 3, subjects: ['050'] }) as unknown as PlannerState['exams'][number];
    const base = device(start, T(2), { exams: [exam('pt1', '2027-01-08')] });
    const ipad = device(base, T(3), { exams: [{ ...base.exams[0], scores: { '050': 88 } }] });
    const laptop = device(base, T(4), { exams: [...base.exams, exam('pt2', '2027-02-08')] });
    for (const m of both(ipad, laptop)) {
      expect(m.exams.map((e) => e.id)).toEqual(['pt1', 'pt2']);
      expect(m.exams[0].scores).toEqual({ '050': 88 });
    }
  });

  it('takes the whole part when an earlier version of the planner changed it last', () => {
    const base = set(start, T(2), { taughtTopics: { '050-01': '2027-01-02' } });
    const old = { ...base, updatedAt: T(6), settings: { ...base.settings, taughtTopics: { '081-01': '2027-01-10' } } };
    old.changed = { ...base.changed, 'settings.taughtTopics': T(6) };
    const ipad = set(base, T(5), { taughtTopics: { '050-01': '2027-01-02', '050-02': '2027-01-10' } });
    for (const m of both(old, ipad)) expect(Object.keys(m.settings.taughtTopics!)).toEqual(['081-01']);
  });

  it('brings three devices to the same data, each entry as it was changed last', () => {
    for (let seed = 1; seed <= 40; seed++) {
      let x = seed * 7919;
      const rnd = (n: number) => (x = (x * 48271) % 2147483647) % n;
      let clock = Date.parse(T(2));
      const last = new Map<string, number | undefined>();
      let cloud: PlannerState = { ...start, changed: stampChanges(start, {}, T(1)) };
      const own = [cloud, cloud, cloud];
      for (let i = 0; i < 60; i++) {
        const d = rnd(3);
        if (rnd(3) === 0) {
          cloud = mergeStates(own[d], cloud);
          own[d] = cloud;
          continue;
        }
        const key = `2027-02-0${1 + rnd(6)}`;
        const value = rnd(4) === 0 ? undefined : i + 1;
        const { [key]: before, ...rest } = own[d].settings.dayMinutes ?? {};
        if (before === value) continue;
        own[d] = set(own[d], new Date((clock += 60000)).toISOString(), { dayMinutes: value ? { ...rest, [key]: value } : rest });
        last.set(key, value);
      }
      for (const d of [0, 1, 2, 0, 1]) own[d] = cloud = mergeStates(own[d], cloud);
      const want = Object.fromEntries([...last].filter(([, v]) => v !== undefined));
      for (const s of own.slice(0, 2)) {
        expect(s.settings.dayMinutes ?? {}).toEqual(want);
        expect(sameData(mergeStates(s, cloud), cloud)).toBe(true);
      }
      expect(own[2].settings.dayMinutes ?? {}).toEqual(want);
    }
  });
});

describe('topic notes in a sync', () => {
  const at = (d: string) => `2027-01-0${d}T10:00:00.000Z`;
  it('keeps notes from both devices, the newer one of each topic, deleted ones included', () => {
    const a: PlannerState = {
      ...defaultState(),
      updatedAt: at('5'),
      notes: { '050-07': { text: 'old', at: at('1') }, '061-02': { text: 'only here', at: at('2') }, '062-01': { text: '', at: at('4') } },
    };
    const b: PlannerState = {
      ...defaultState(),
      updatedAt: at('3'),
      notes: { '050-07': { text: 'new', at: at('3') }, '062-01': { text: 'came back?', at: at('2') } },
    };
    const m = mergeStates(a, b);
    expect(m.notes).toEqual({
      '050-07': { text: 'new', at: at('3') },
      '061-02': { text: 'only here', at: at('2') },
      '062-01': { text: '', at: at('4') },
    });
    expect(mergeStates(b, a).notes).toEqual(m.notes);
    expect(mergeStates(defaultState(), defaultState()).notes).toBeUndefined();
  });
});
