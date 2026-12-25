import { useEffect, useLayoutEffect, useMemo } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { addDays, today } from '../domain/dates';
import { forecast } from '../engine/planner';
import { snapshot, useStore } from '../store/useStore';
import type { PlannerState } from '../domain/types';
import { goToPart } from './scroll';

/** The planner data without the actions; changes whenever anything is saved. */
export function usePlanner(): PlannerState {
  const s = useStore();
  return useMemo(() => snapshot(s), [s.updatedAt, s.settings, s.logs, s.exams, s.timetable, s.plans, s.subjectStatus, s.bankStats]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** First day shown in forecasts: today, or the plan start if it lies ahead. */
export const forecastFrom = (s: PlannerState) => (today() < s.settings.planStart ? s.settings.planStart : today());

type Forecast = ReturnType<typeof forecast>;
const FORECASTS = new WeakMap<object, Map<string, Forecast>>();

/**
 * The forecast from a day, shared by every page while the data stands: Today, the Calendar and a day's
 * page ask for the same days, and a longer one serves a shorter ask. Each component gets its own copy of
 * the state (usePlanner), so it is keyed by the parts the plan is made from, not by that copy.
 */
export function cachedForecast(s: PlannerState, from: string, days: number): Forecast {
  const parts: object[] = [s.settings, s.logs, s.exams, s.timetable, s.plans, s.subjectStatus, s.bankStats ?? FORECASTS];
  let map: WeakMap<object, unknown> = FORECASTS as WeakMap<object, unknown>;
  for (const p of parts.slice(0, -1)) {
    let next = map.get(p) as WeakMap<object, unknown> | undefined;
    if (!next) map.set(p, (next = new WeakMap()));
    map = next;
  }
  const last = parts[parts.length - 1];
  let byFrom = map.get(last) as Map<string, Forecast> | undefined;
  if (!byFrom) map.set(last, (byFrom = new Map()));
  const have = byFrom.get(from);
  if (have && have.length >= days) return have.slice(0, days);
  const fc = forecast(s, from, days);
  byFrom.set(from, fc);
  return fc;
}

export function useForecast(days: number, from?: string) {
  const s = usePlanner();
  const start = from ?? forecastFrom(s);
  return useMemo(() => cachedForecast(s, start, days), [s, start, days]);
}

export const isPastOrToday = (d: string) => d <= today();
export const tomorrow = () => addDays(today(), 1);

/** Links like /guide#extension or /settings#set-reviews open the page at that part, also when tapped again. */
export function usePartFromLink() {
  const { hash, key } = useLocation();
  useEffect(() => {
    if (hash) goToPart(hash.slice(1));
  }, [hash, key]);
}

/** A page you open starts at its top; going back keeps the place where you were. */
export function useTopOfPage() {
  const { pathname } = useLocation();
  const how = useNavigationType();
  useLayoutEffect(() => {
    if (how !== 'POP') window.scrollTo(0, 0);
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
}
