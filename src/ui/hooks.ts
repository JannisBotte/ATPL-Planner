import { useMemo } from 'react';
import { addDays, today } from '../domain/dates';
import { forecast } from '../engine/planner';
import { snapshot, useStore } from '../store/useStore';
import type { PlannerState } from '../domain/types';

/** The planner data without the actions; changes whenever anything is saved. */
export function usePlanner(): PlannerState {
  const s = useStore();
  return useMemo(() => snapshot(s), [s.updatedAt, s.settings, s.logs, s.exams, s.timetable, s.plans, s.subjectStatus, s.bankStats]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** First day shown in forecasts: today, or the plan start if it lies ahead. */
export const forecastFrom = (s: PlannerState) => (today() < s.settings.planStart ? s.settings.planStart : today());

export function useForecast(days: number, from?: string) {
  const s = usePlanner();
  const start = from ?? forecastFrom(s);
  return useMemo(() => forecast(s, start, days), [s, start, days]);
}

export const isPastOrToday = (d: string) => d <= today();
export const tomorrow = () => addDays(today(), 1);
