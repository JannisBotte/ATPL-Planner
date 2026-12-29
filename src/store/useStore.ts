import { openedByLesson, withHad } from '../engine/phases';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { addDays, today } from '../domain/dates';
import { defaultState } from '../domain/defaults';
import { uid } from '../domain/id';
import { lessonSlot, recordLessonTopics, withLessonTopics } from '../domain/lessonTopics';
import type {
  Bank,
  Exam,
  FocusDay,
  ISODate,
  Motivation,
  PlannerState,
  ResultLog,
  Settings,
  SubjectCode,
  SubjectStatus,
  TimetableEntry,
} from '../domain/types';
import { planDay, refreshPlan } from '../engine/planner';
import { dropResults, restoreResults, saveEntered, saveResult } from '../engine/results';
import { acceptSync, applySync, type Choice, type Proposal } from '../import/extensionBridge';
import { mergeDoubles } from '../import/doubles';
import { importState } from '../import/jsonBackup';
import { lessonKey } from '../import/lessonMatch';
import { mergeAttempts, type SyncPayload } from '../shared/schema';
import { applyRows, correctionsFrom, type ImportRow, type ImportSource } from '../import/timetableImport';
import { stampChanges } from '../sync/merge';

interface Actions {
  /**
   * Brings today's plan up to date with everything saved so far: the first time it is looked at, and after
   * every change. Sets already done stay as they were. Does nothing when the plan stays the same.
   */
  refreshToday: () => void;
  updateSettings: (patch: Partial<Settings>) => void;
  /** Your reason, the game switch and the badges seen: no change to the plan, so nothing is planned again. */
  setMotivation: (patch: Partial<Motivation>) => void;
  /** Adds destinations of study days or missions done; plans stay. */
  addToLogbook: (add: Pick<Settings, 'flights' | 'missions'>) => void;
  /** Answers a one-time question on Today; with `restDays` those days become rest days and their plans are made again. */
  answerAsk: (id: string, restDays?: string[]) => void;
  setSubjectStatus: (code: SubjectCode, status: SubjectStatus) => void;
  upsertExam: (e: Exam) => void;
  removeExam: (id: string) => void;
  /** Replaces every LBA exam day with these (the LBA is edited as one). */
  setLba: (days: Exam[]) => void;
  upsertEntry: (e: TimetableEntry) => void;
  removeEntry: (id: string) => void;
  /** Brings a removed lesson back as it was, without the ticks a newly set lesson gives. */
  restoreEntry: (e: TimetableEntry) => void;
  /** Saves a result in place of any earlier one of the same set that day; returns its id. */
  addLog: (l: Omit<ResultLog, 'id'>) => string;
  /** Saves results entered by hand: a change replaces the result changed, a new one any earlier result of its set. */
  saveResults: (logs: Omit<ResultLog, 'id'>[], opts?: { replaceId?: string; replaceTask?: { taskId: string; date: string } }) => void;
  removeLogs: (ids: string[]) => void;
  /** Brings removed results back. */
  restoreLogs: (logs: ResultLog[]) => void;
  /** Counts results once that you entered and the extension read too. */
  mergeDoubles: () => void;
  toggleRestDay: (d: ISODate) => void;
  /** Saves your note on a topic; an empty text deletes it. */
  setNote: (topic: string, text: string) => void;
  /** Sets the study minutes of one day, or (null) gives it its usual time back. */
  setDayMinutes: (d: ISODate, minutes: number | null) => void;
  /** Gives a day to one subject (mostly or wholly), or takes the focus away with null. */
  setFocusDay: (d: ISODate, focus: FocusDay | null) => void;
  /** Says which subtopics of a topic you have had in class: all, some or none of them. */
  setHad: (topic: string, subs: string[]) => void;
  /** The same for several topics at once: topic to the subtopics had (none: not had yet). */
  setHadMany: (had: Record<string, string[]>) => void;
  /** Replaces the earlier import of the same source for the imported dates; remembers corrections. Returns what changed. */
  importTimetable: (rows: ImportRow[], source: ImportSource) => { added: number; removed: number; newExams: number };
  applyExtension: (p: SyncPayload) => void;
  /** Takes over what was confirmed in the review of new results. */
  acceptProposal: (p: Proposal, c: Choice) => void;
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
  ...(s.historyFrom ? { historyFrom: s.historyFrom } : {}),
  ...(s.notes ? { notes: s.notes } : {}),
  ...(s.lessonTopics ? { lessonTopics: s.lessonTopics } : {}),
  ...(s.changed ? { changed: s.changed } : {}),
});
export const snapshot = pick;
/** The parts not every copy has: taken out when a copy replaces the data, or those of the one before would stay. */
const NONE = { historyFrom: undefined, notes: undefined, lessonTopics: undefined, changed: undefined };

/** Future plans are recalculated from the data; past and today's plans stay as they were fixed. */
const dropFuturePlans = (plans: PlannerState['plans']) => Object.fromEntries(Object.entries(plans).filter(([d]) => d <= today()));

export const useStore = create<Store>()(
  persist(
    (rawSet, get) => {
      // every change records which parts it touched, so a sync with another device keeps the newest of each
      const set = (p: Partial<Store> | ((s: Store) => Partial<Store>)) =>
        rawSet((s) => {
          const patch = typeof p === 'function' ? p(s) : p;
          return { ...patch, changed: { ...stampChanges(pick(s), patch), ...patch.changed } };
        });
      return {
        ...defaultState(),
        refreshToday: () => {
          const t = today();
          const s = get();
          if (t < s.settings.planStart) return;
          const old = s.plans[t];
          const next = refreshPlan(old, pick(s), planDay(t, pick(s), [], t));
          if (next === old) return;
          const now = new Date().toISOString();
          // only a rebuilt plan is stamped: the first one of a day gives way to one another device fixed before (see mergeStates)
          set({ plans: { ...s.plans, [t]: next }, updatedAt: now, ...(old && { changed: { [`plan.${t}`]: now } }) });
        },
        updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch }, plans: dropFuturePlans(s.plans), ...stamp() })),
        setMotivation: (patch) =>
          set((s) => ({ settings: { ...s.settings, motivation: { ...s.settings.motivation, ...patch } }, ...stamp() })),
        addToLogbook: ({ flights, missions }) =>
          set((s) => ({
            settings: {
              ...s.settings,
              ...(flights && { flights: { ...s.settings.flights, ...flights } }),
              ...(missions && { missions: { ...s.settings.missions, ...missions } }),
            },
            ...stamp(),
          })),
        answerAsk: (id, restDays = []) =>
          set((s) => {
            const add = restDays.filter((d) => !s.settings.restDays.includes(d));
            const plans = Object.fromEntries(Object.entries(s.plans).filter(([d]) => !add.includes(d) || d < today()));
            return {
              settings: {
                ...s.settings,
                asked: [...new Set([...(s.settings.asked ?? []), id])],
                restDays: [...s.settings.restDays, ...add],
              },
              plans,
              ...stamp(),
            };
          }),
        setSubjectStatus: (code, status) => set((s) => ({ subjectStatus: { ...s.subjectStatus, [code]: status }, ...stamp() })),
        upsertExam: (e) => set((s) => ({ exams: [...s.exams.filter((x) => x.id !== e.id), e], ...stamp() })),
        removeExam: (id) => set((s) => ({ exams: s.exams.filter((x) => x.id !== id), ...stamp() })),
        setLba: (days) => set((s) => ({ exams: [...s.exams.filter((x) => x.kind !== 'lba'), ...days], ...stamp() })),
        upsertEntry: (e) =>
          set((s) => {
            const before = s.timetable.find((x) => x.id === e.id);
            const lessonTopics = recordLessonTopics(s.lessonTopics, before, e, new Date().toISOString());
            // an imported lesson given another type or subject: the next calendar update does the same
            const fixed =
              before && e.title && (e.source === 'ical' || e.source === 'pdf') && (before.kind !== e.kind || before.subject !== e.subject);
            // what you now set on a past lesson was had, also if you unticked it before (a later lesson opens it on its day)
            const settings = { ...s.settings, ...openedByLesson(s.settings, before, e, today()) };
            return {
              settings,
              timetable: [...s.timetable.filter((x) => x.id !== e.id), e],
              ...(lessonTopics ? { lessonTopics } : {}),
              ...(fixed
                ? {
                    settings: {
                      ...settings,
                      lessonMap: { ...s.settings.lessonMap, [lessonKey(e.title!)]: { kind: e.kind, subject: e.subject } },
                    },
                  }
                : {}),
              ...stamp(),
            };
          }),
        removeEntry: (id) => set((s) => ({ timetable: s.timetable.filter((x) => x.id !== id), ...stamp() })),
        restoreEntry: (e) => set((s) => ({ timetable: [...s.timetable.filter((x) => x.id !== e.id), e], ...stamp() })),
        addLog: (l) => {
          const id = uid('l');
          set((s) => ({ ...saveResult(s, { at: new Date().toISOString(), ...l, id }), ...stamp() }));
          return id;
        },
        saveResults: (logs, opts = {}) =>
          set((s) => ({
            ...saveEntered(
              s,
              logs.map((l) => ({ ...l, id: uid('l') })),
              { ...opts, now: new Date().toISOString() },
            ),
            ...stamp(),
          })),
        removeLogs: (ids) => set((s) => ({ ...dropResults(s, ids), ...stamp() })),
        restoreLogs: (logs) => set((s) => ({ ...restoreResults(s, logs), ...stamp() })),
        mergeDoubles: () => set((s) => ({ ...mergeDoubles(pick(s)), ...stamp() })),
        setNote: (topic, text) =>
          set((s) => ({ notes: { ...s.notes, [topic]: { text: text.trim().slice(0, 2000), at: new Date().toISOString() } }, ...stamp() })),
        setDayMinutes: (d, minutes) =>
          set((s) => {
            // days long past are dropped, so the list stays short
            const keep = Object.entries(s.settings.dayMinutes ?? {}).filter(([k]) => k !== d && k >= addDays(today(), -30));
            const dayMinutes = Object.fromEntries(minutes == null ? keep : [...keep, [d, minutes]]);
            return {
              settings: { ...s.settings, dayMinutes, restDays: s.settings.restDays.filter((x) => x !== d) },
              plans: dropFuturePlans(s.plans),
              ...stamp(),
            };
          }),
        setFocusDay: (d, focus) =>
          set((s) => {
            // days long past are dropped, so the list stays short
            const keep = Object.entries(s.settings.focusDays ?? {}).filter(([k]) => k !== d && k >= addDays(today(), -30));
            const focusDays = Object.fromEntries(focus ? [...keep, [d, focus]] : keep);
            const { [d]: _p, ...plans } = s.plans;
            return { settings: { ...s.settings, focusDays }, plans: d >= today() ? plans : s.plans, ...stamp() };
          }),
        setHad: (topic, subs) =>
          set((s) => ({
            settings: { ...s.settings, ...withHad(s.settings, topic, subs, today()) },
            plans: dropFuturePlans(s.plans),
            ...stamp(),
          })),
        setHadMany: (had) =>
          set((s) => ({
            settings: {
              ...s.settings,
              ...Object.entries(had).reduce<Pick<PlannerState['settings'], 'taughtTopics' | 'notTaught'>>(
                (a, [topic, subs]) => withHad(a, topic, subs, today()),
                s.settings,
              ),
            },
            plans: dropFuturePlans(s.plans),
            ...stamp(),
          })),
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
          // topics set before this record was kept: kept from now on
          const lessonTopics = s.timetable.reduce(
            (m, e) => (e.topics?.length && !m?.[lessonSlot(e)] ? recordLessonTopics(m, undefined, e, s.updatedAt) : m),
            s.lessonTopics,
          );
          const r = applyRows(pick(s), rows, source, uid);
          const corrections = correctionsFrom(rows);
          set({
            timetable: withLessonTopics(r.timetable, lessonTopics),
            ...(lessonTopics ? { lessonTopics } : {}),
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
        acceptProposal: (p, c) => set((s) => ({ ...acceptSync(pick(s), p, c), ...stamp() })),
        replaceAll: (state) => rawSet({ ...NONE, ...state }),
        restore: (text) => set({ ...NONE, ...importState(text), changed: undefined, ...stamp() }),
        // this device starts like a new one: with sync on, the data of your other devices comes back
        reset: () => rawSet({ ...NONE, ...defaultState() }),
      };
    },
    {
      name: 'atplPlanner.v1',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: pick,
      merge: (saved, now) => ({ ...now, ...NONE, ...(saved as PlannerState) }),
    },
  ),
);

/**
 * Results the extension read on this browser and that wait for confirmation. Kept per device,
 * not part of sync or backup: the newest figures per bank, merged by topic id.
 */
interface PendingStore {
  payloads: Partial<Record<Bank, SyncPayload>>;
  add: (p: SyncPayload) => void;
  clear: () => void;
}

export const usePending = create<PendingStore>()(
  persist(
    (set) => ({
      payloads: {},
      add: (p) =>
        set((s) => {
          const old = s.payloads[p.source];
          const rows = new Map((old?.stats ?? []).map((r) => [r.id, r]));
          if (!old || old.capturedAt <= p.capturedAt) for (const r of p.stats ?? []) rows.set(r.id, r);
          const newer = !old || old.capturedAt <= p.capturedAt ? p : old;
          return {
            payloads: {
              ...s.payloads,
              [p.source]: {
                ...newer,
                stats: [...rows.values()],
                exams: p.exams ?? old?.exams,
                timetable: p.timetable ?? old?.timetable,
                attempts: mergeAttempts(old?.attempts, p.attempts),
              },
            },
          };
        }),
      clear: () => set({ payloads: {} }),
    }),
    {
      name: 'atplPlanner.pending',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ payloads: s.payloads }),
    },
  ),
);

/**
 * Another tab of the planner saved something: this one takes it over, or its next change would write the older data back.
 * Everything a tab changes is saved at once, so there is nothing of its own to lose. Returns a function that stops it.
 */
export function followOtherTabs(): () => void {
  const on = (e: StorageEvent) => {
    if (e.newValue == null) return;
    if (e.key === useStore.persist.getOptions().name) void useStore.persist.rehydrate();
    if (e.key === usePending.persist.getOptions().name) void usePending.persist.rehydrate();
  };
  window.addEventListener('storage', on);
  return () => window.removeEventListener('storage', on);
}
