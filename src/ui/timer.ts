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

export const startTimer = (date: ISODate, taskId: string, now: number): SetTimer => ({
  date,
  taskId,
  startedAt: now,
  doneMs: 0,
  paused: false,
});
export const pauseTimer = (t: SetTimer, now: number): SetTimer => (t.paused ? t : { ...t, doneMs: elapsedMs(t, now), paused: true });
export const resumeTimer = (t: SetTimer, now: number): SetTimer => (t.paused ? { ...t, startedAt: now, paused: false } : t);

interface TimerStore {
  timer: SetTimer | null;
  start: (date: ISODate, taskId: string) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
}

/** One timer at a time: starting it on another set replaces it. */
export const useTimer = create<TimerStore>()(
  persist(
    (set) => ({
      timer: null,
      start: (date, taskId) => set({ timer: startTimer(date, taskId, Date.now()) }),
      pause: () => set((s) => ({ timer: s.timer && pauseTimer(s.timer, Date.now()) })),
      resume: () => set((s) => ({ timer: s.timer && resumeTimer(s.timer, Date.now()) })),
      stop: () => set({ timer: null }),
    }),
    { name: 'atplPlanner.timer', version: 1, storage: createJSONStorage(() => localStorage) },
  ),
);
