import { addDays, today } from './dates';
import type { PlannerState, ResultInput, Settings } from './types';

export function defaultSettings(): Settings {
  const t = today();
  return {
    name: '',
    planStart: t,
    courseEnd: addDays(t, 120),
    dayProfiles: { school: 150, off: 300, study: 420 },
    weekendDays: [0, 6],
    restDays: [],
    coverageTarget: 1,
    mockDays: 21,
    last100Days: 10,
    ptPrepShare: 0.6,
    speed: 1,
    useMeasuredSpeed: true,
    atplqCountry: 'Germany (LBA)',
    atplqFilter: 'Only real exam questions',
    atplqSubjectTotals: {},
  };
}

export function defaultState(): PlannerState {
  return {
    version: 1,
    updatedAt: new Date(0).toISOString(),
    settings: defaultSettings(),
    subjectStatus: {},
    exams: [],
    timetable: [],
    logs: [],
    bankStats: { atplq: {}, freetas: {} },
    plans: {},
    lastSync: {},
    deletedLogs: [],
  };
}

/** How results get in, also for settings saved before there was a choice. */
export const resultInputOf = (s: Settings): ResultInput => s.resultInput ?? (s.askBeforeSync === false ? 'auto' : 'ask');
