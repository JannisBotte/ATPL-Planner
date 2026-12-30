import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { addDays, today } from '../domain/dates';
import { forecast } from '../engine/planner';
import { snapshot, useStore } from '../store/useStore';
import type { DayPlan, PlannerState } from '../domain/types';
import { journey, type Journey } from '../engine/journey';
import { goToPart } from './scroll';

/** The hour of the day, kept up while the page stays open. */
export function useHour(): number {
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => {
    const look = () => setHour(new Date().getHours());
    const id = setInterval(look, 60_000);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  return hour;
}

let shared: PlannerState | null = null;
/** The planner data without the actions; changes whenever anything is saved, and is the same object for every component. */
export function usePlanner(): PlannerState {
  const s = useStore();
  return useMemo(() => {
    const had = shared;
    const parts = ['updatedAt', 'settings', 'logs', 'exams', 'timetable', 'plans', 'subjectStatus', 'bankStats', 'openQuestions'] as const;
    return had && parts.every((k) => had[k] === s[k]) ? had : (shared = snapshot(s));
  }, [s.updatedAt, s.settings, s.logs, s.exams, s.timetable, s.plans, s.subjectStatus, s.bankStats, s.openQuestions]); // eslint-disable-line react-hooks/exhaustive-deps
}

const JOURNEYS = new WeakMap<PlannerState, { date: string; plan?: DayPlan; way: Journey }>();
/** The journey, worked out once while the data stands: several cards and the run beside the account ask for it. */
export function cachedJourney(s: PlannerState, date: string, plan: DayPlan | undefined = s.plans[date]): Journey {
  const had = JOURNEYS.get(s);
  if (had && had.date === date && had.plan === plan) return had.way;
  const way = journey(s, date, plan);
  JOURNEYS.set(s, { date, plan, way });
  return way;
}

/** First day shown in forecasts: today, or the plan start if it lies ahead. */
export const forecastFrom = (s: PlannerState) => (today() < s.settings.planStart ? s.settings.planStart : today());

type Forecast = ReturnType<typeof forecast>;
const FORECASTS = new WeakMap<object, Map<string, Forecast>>();

/**
 * The forecast from a day, shared by every page while the data stands: Today, the Calendar and a day's
 * page ask for the same days, and a longer one serves a shorter ask. Keyed by the parts the plan is made
 * from, so a change that touches none of them keeps it.
 */
export function cachedForecast(s: PlannerState, from: string, days: number): Forecast {
  const parts: object[] = [s.settings, s.logs, s.exams, s.timetable, s.plans, s.subjectStatus, s.openQuestions ?? FORECASTS, s.bankStats ?? FORECASTS]; // prettier-ignore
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
