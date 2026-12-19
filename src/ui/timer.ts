import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { ISODate } from '../domain/types';

/** A timer for one set; kept on this device only (not synced), so it survives a reload or switching apps. */
export interface SetTimer {
  date: ISODate;
  taskId: string;
  /** When it was last started or resumed (ms since 1970). */
  startedAt: number;
  /** Time counted before that, while it ran earlier. */
  doneMs: number;
  paused: boolean;
  /** Time on the timer when the current focus block began (after the last break). */
  blockFrom?: number;
  /** While on a break: when it ends (ms since 1970). */
  breakUntil?: number;
  /** "Just 15 minutes": the small goal you started with; dropped once you choose to keep going. */
  goalMin?: number;
}

/** Time on the timer at `now`. */
export const elapsedMs = (t: SetTimer, now: number) => t.doneMs + (t.paused ? 0 : Math.max(0, now - t.startedAt));
/** Whole minutes for a result: rounded, at least 1. */
export const minutesOf = (ms: number) => Math.max(1, Math.round(ms / 60000));
/** mm:ss, or h:mm:ss from an hour. */
export function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
}

export const startTimer = (date: ISODate, taskId: string, now: number, goalMin?: number): SetTimer => ({
  date,
  taskId,
  startedAt: now,
  doneMs: 0,
  paused: false,
  ...(goalMin ? { goalMin } : {}),
});
/** The small goal is reached. */
export const goalReached = (t: SetTimer, now: number) => t.goalMin != null && elapsedMs(t, now) >= t.goalMin * 60000;
export const pauseTimer = (t: SetTimer, now: number): SetTimer => (t.paused ? t : { ...t, doneMs: elapsedMs(t, now), paused: true });
/** Resume; after a break, a new focus block begins. */
export const resumeTimer = (t: SetTimer, now: number): SetTimer =>
  t.paused ? { ...t, startedAt: now, paused: false, breakUntil: undefined, ...(t.breakUntil != null ? { blockFrom: t.doneMs } : {}) } : t;

/** Break length in minutes for each focus length. */
export const BREAK_MIN: Record<25 | 50, number> = { 25: 5, 50: 10 };
/** Focus time since the last break. */
export const focusMs = (t: SetTimer, now: number) => elapsedMs(t, now) - (t.blockFrom ?? 0);
/** A break is due once the focus block reaches `every` minutes (0 = never). */
export const breakDue = (t: SetTimer, now: number, every: number) => every > 0 && !t.paused && focusMs(t, now) >= every * 60000;
/** Take a break: the timer stops (a break is not study time) and a countdown starts. */
export const takeBreak = (t: SetTimer, now: number, minutes: number): SetTimer => ({
  ...pauseTimer(t, now),
  breakUntil: now + minutes * 60000,
});
/** Skip this break: the next one comes after another full focus block. */
export const skipBreak = (t: SetTimer, now: number): SetTimer => ({ ...t, blockFrom: elapsedMs(t, now) });

interface TimerStore {
  timer: SetTimer | null;
  start: (date: ISODate, taskId: string, goalMin?: number) => void;
  /** Past the small goal: carry on without it. */
  keepGoing: () => void;
  pause: () => void;
  resume: () => void;
  takeBreak: (minutes: number) => void;
  skipBreak: () => void;
  stop: () => void;
}

/** One timer at a time: starting it on another set replaces it. */
export const useTimer = create<TimerStore>()(
  persist(
    (set) => ({
      timer: null,
      start: (date, taskId, goalMin) => set({ timer: startTimer(date, taskId, Date.now(), goalMin) }),
      keepGoing: () => set((s) => ({ timer: s.timer && { ...s.timer, goalMin: undefined } })),
      pause: () => set((s) => ({ timer: s.timer && pauseTimer(s.timer, Date.now()) })),
      resume: () => set((s) => ({ timer: s.timer && resumeTimer(s.timer, Date.now()) })),
      takeBreak: (minutes) => set((s) => ({ timer: s.timer && takeBreak(s.timer, Date.now(), minutes) })),
      skipBreak: () => set((s) => ({ timer: s.timer && skipBreak(s.timer, Date.now()) })),
      stop: () => set({ timer: null }),
    }),
    { name: 'atplPlanner.timer', version: 1, storage: createJSONStorage(() => localStorage) },
  ),
);
