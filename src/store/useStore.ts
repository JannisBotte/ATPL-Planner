import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { today } from '../domain/dates';
import { defaultState } from '../domain/defaults';
import { uid } from '../domain/id';
import type { Exam, ISODate, PlannerState, ResultLog, Settings, SubjectCode, SubjectStatus, TimetableEntry } from '../domain/types';
import { planDay } from '../engine/planner';
import { applySync } from '../import/extensionBridge';
import { importState } from '../import/jsonBackup';
import type { SyncPayload } from '../shared/schema';
import { applyRows, correctionsFrom, type ImportRow, type ImportSource } from '../import/timetableImport';

interface Actions {
  /** Fix today's plan the first time it is looked at, so it does not change during the day. */
  freezeToday: () => void;
  rebuildToday: () => void;
  updateSettings: (patch: Partial<Settings>) => void;
  setSubjectStatus: (code: SubjectCode, status: SubjectStatus) => void;
  upsertExam: (e: Exam) => void;
  removeExam: (id: string) => void;
  upsertEntry: (e: TimetableEntry) => void;
  removeEntry: (id: string) => void;
  addLog: (l: Omit<ResultLog, 'id'>) => void;
  removeLog: (id: string) => void;
  toggleRestDay: (d: ISODate) => void;
  /** Replaces the earlier import of the same source for the imported dates; remembers corrections. Returns what changed. */
  importTimetable: (rows: ImportRow[], source: ImportSource) => { added: number; removed: number; newExams: number };
  applyExtension: (p: SyncPayload) => void;
  replaceAll: (s: PlannerState) => void;
  restore: (text: string) => void;
  reset: () => void;
}

export type Store = PlannerState & Actions;

const stamp = () => ({ updatedAt: new Date().toISOString() });
const pick = (s: Store): PlannerState => ({
  version: s.version,
  updatedAt: s.updatedAt,
  settings: s.settings,
  subjectStatus: s.subjectStatus,
  exams: s.exams,
  timetable: s.timetable,
  logs: s.logs,
  bankStats: s.bankStats,
  plans: s.plans,
  lastSync: s.lastSync,
  deletedLogs: s.deletedLogs,
});
export const snapshot = pick;

/** Future plans are recalculated from the data; past and today's plans stay as they were fixed. */
const dropFuturePlans = (plans: PlannerState['plans']) => Object.fromEntries(Object.entries(plans).filter(([d]) => d <= today()));

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      ...defaultState(),
      freezeToday: () => {
        const t = today();
        const s = get();
        if (s.plans[t] || t < s.settings.planStart) return;
        set({ plans: { ...s.plans, [t]: planDay(t, pick(s)) }, ...stamp() });
      },
      rebuildToday: () => {
        const t = today();
        const s = get();
        const { [t]: _old, ...rest } = s.plans;
        set({ plans: { ...rest, [t]: planDay(t, { ...pick(s), plans: rest }) }, ...stamp() });
      },
      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch }, plans: dropFuturePlans(s.plans), ...stamp() })),
      setSubjectStatus: (code, status) => set((s) => ({ subjectStatus: { ...s.subjectStatus, [code]: status }, ...stamp() })),
      upsertExam: (e) => set((s) => ({ exams: [...s.exams.filter((x) => x.id !== e.id), e], ...stamp() })),
      removeExam: (id) => set((s) => ({ exams: s.exams.filter((x) => x.id !== id), ...stamp() })),
      upsertEntry: (e) => set((s) => ({ timetable: [...s.timetable.filter((x) => x.id !== e.id), e], ...stamp() })),
      removeEntry: (id) => set((s) => ({ timetable: s.timetable.filter((x) => x.id !== id), ...stamp() })),
      addLog: (l) =>
        set((s) => ({
          logs: [...s.logs.filter((x) => !(l.taskId && x.taskId === l.taskId && x.date === l.date)), { ...l, id: uid('l') }],
          ...stamp(),
        })),
      removeLog: (id) => set((s) => ({ logs: s.logs.filter((x) => x.id !== id), deletedLogs: [...s.deletedLogs, id], ...stamp() })),
      toggleRestDay: (d) =>
        set((s) => {
          const on = s.settings.restDays.includes(d);
          const { [d]: _p, ...plans } = s.plans;
          return {
            settings: { ...s.settings, restDays: on ? s.settings.restDays.filter((x) => x !== d) : [...s.settings.restDays, d] },
            plans: d >= today() ? plans : s.plans,
            ...stamp(),
          };
        }),
      importTimetable: (rows, source) => {
        const s = get();
        const r = applyRows(pick(s), rows, source, uid);
        const corrections = correctionsFrom(rows);
        set({
          timetable: r.timetable,
          exams: r.exams,
          settings: {
            ...s.settings,
            lessonMap: { ...s.settings.lessonMap, ...corrections },
            ...(source === 'ical' ? { calendarSyncedAt: new Date().toISOString() } : {}),
          },
          plans: dropFuturePlans(s.plans),
          ...stamp(),
        });
        return { added: r.added, removed: r.removed, newExams: r.newExams };
      },
      applyExtension: (p) => set((s) => ({ ...applySync(pick(s), p, today()), ...stamp() })),
      replaceAll: (state) => set({ ...state }),
      restore: (text) => set({ ...importState(text), ...stamp() }),
      reset: () => set({ ...defaultState(), ...stamp() }),
    }),
    {
      name: 'atplPlanner.v1',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: pick,
    },
  ),
);
