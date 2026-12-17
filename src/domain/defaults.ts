import { addDays, today } from './dates';
import type { PlannerState, ResultInput, ReviewPreset, Settings } from './types';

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
/** How results get in. Everything the extension reads is always checked by you first: 'auto' (no longer offered) asks too. */
export const resultInputOf = (s: Settings): ResultInput => (s.resultInput === 'manual' ? 'manual' : 'ask');

/** Gaps in days between reviews of a topic, per preset. */
export const REVIEW_PRESETS: Record<ReviewPreset, number[]> = {
  gentle: [2, 5, 12, 25, 45],
  standard: [1, 3, 7, 14, 30],
  intense: [1, 2, 4, 8, 16],
};

export interface ReviewConfig {
  preset: ReviewPreset;
  intervals: number[];
  keepMark: number;
  afterMiss: 'back' | 'restart';
  share: number;
  beforeExams: boolean;
  custom: boolean;
}

/** Own gaps are used when they make sense: 3 to 8 steps, each 1-90 days and longer than the one before. */
export function validIntervals(xs: number[] | undefined): xs is number[] {
  return (
    !!xs && xs.length >= 3 && xs.length <= 8 && xs.every((x, i) => Number.isInteger(x) && x >= 1 && x <= 90 && (i === 0 || x > xs[i - 1]))
  );
}

const clamp = (x: number | undefined, lo: number, hi: number, d: number) =>
  x == null || !Number.isFinite(x) ? d : Math.min(hi, Math.max(lo, x));

/** The review settings with defaults filled in, also for settings saved before there were any. */
export function reviewConfig(s: Pick<Settings, 'review'>): ReviewConfig {
  const r = s.review;
  const preset = r?.preset && r.preset in REVIEW_PRESETS ? r.preset : 'standard';
  const custom = validIntervals(r?.intervals);
  return {
    preset,
    intervals: custom ? r!.intervals! : REVIEW_PRESETS[preset],
    keepMark: clamp(r?.keepMark, 60, 90, 75),
    afterMiss: r?.afterMiss === 'restart' ? 'restart' : 'back',
    share: clamp(r?.share, 0.2, 0.7, 0.45),
    beforeExams: r?.beforeExams !== false,
    custom,
  };
}

/** The ATPLQ countries and authorities chosen: the list, or the single one older data has. */
export const atplqCountriesOf = (s: Pick<Settings, 'atplqCountry' | 'atplqCountries'>): string[] =>
  s.atplqCountries?.length ? s.atplqCountries : s.atplqCountry ? [s.atplqCountry] : [];
