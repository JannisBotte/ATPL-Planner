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
