/**
 * The way to the next exam as a journey: every study day is one flight, and every set done brings it a part of the way.
 * The next day starts where you landed. A flight not finished waits in the air and lands with the first set of the next
 * study day, so nothing piles up. Your rank says which aircraft you fly and so how far you get; the last study day
 * before an exam brings you home. Pure.
 */
import { addDays, daysBetween } from '../domain/dates';
import type { DayPlan, ISODate, PlannerState } from '../domain/types';
import { aircraftOf, flightHours, ratedFor, reachOf, usualFor } from './fleet';
import { distance } from './flightMap';
import { AIRPORTS, busyOf, JOURNEY, oldFlights, RATED, resultDays, setsOf, type Airport, type Leg } from './flights';
import { levelAt } from './momentum';
import { countryOf } from './passport';
import { minutesAvailable, ptBlocks, lbaSittings } from './phases';

/** What counts as long-haul, in hours; about one day in four it is the first destination, else one to choose. */
const [LONG, LONG_OFTEN] = [7, 0.25];
/** From this many study days before the exam on it only goes closer to home. */
const HOMEWARD = 4;
const HOME = AIRPORTS[0];

export interface TodayFlight {
  leg: Leg;
  /** Sets that fly it, those done, and the part of the way flown (0 to 1). */
  sets: number;
  done: number;
  share: number;
  landed: boolean;
  /** Yesterday's flight still in the air: the first set of today lands it, then `leg` starts there. */
  first: { leg: Leg; share: number; landed: boolean } | null;
  /** Whether `leg` is a flight of its own; false when today's only set just lands yesterday's. */
  own: boolean;
  /** Hours of study planned. */
  hours: number;
  /** Before take-off: destinations that fit the day, the one set now first in line of its own accord. */
  options: Airport[];
  /** How far your aircraft reach, in nautical miles: anywhere within may be chosen. */
  reach: number;
}

export interface Trip {
  exam: string;
  date: ISODate;
  /** This study day of the way to the exam, and how many it has. */
  day: number;
  of: number;
}

export interface Journey {
  /** Flights landed, the first one first, and the day of each. */
  legs: Leg[];
  days: ISODate[];
  today: TodayFlight | null;
  trip: Trip | null;
  /** Destinations flown to that are not kept yet. */
  keep: Record<ISODate, string>;
}

/** The exams with a name and a first day, one for each progress test and LBA sitting. */
const examsOf = (state: PlannerState) =>
  [
    ...ptBlocks(state).map((b) => ({ name: b.name, from: b.from, to: b.to })),
    ...lbaSittings(state).map((x) => ({ name: 'the LBA', from: x.start, to: x.end })),
  ].sort((a, b) => (a.from < b.from ? -1 : 1));

/** Study days from `from` up to the day before `exam`; stops counting at `most`. */
function studyDays(state: PlannerState, from: ISODate, exam: ISODate, most = Infinity): number {
  let n = 0;
  for (let d = from; d < exam && n < most; d = addDays(d, 1)) if (minutesAvailable(d, state) > 0) n++;
  return n;
}

/** The same number between 0 and 1 for the same text, on every device. */
function chance(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (((h ^ (h >>> 16)) >>> 0) + 1) / 4294967298;
}

interface Ask {
  day: ISODate;
  from: Airport;
  /** Where it came from: not straight back. */
  back?: Airport;
  hours: number;
  /** Your rank that day; from RATED on it says which aircraft there are. */
  level: number;
  /** Study days left before the exam, this one included; Infinity when it is far away. */
  left: number;
  been: Map<string, number>;
  lands: Set<string>;
  /** Aircraft flown. */
  types: Set<string>;
}
/** The aircraft of a flight that day. */
const typeOf = (leg: Leg, day: ISODate, level: number, types: Set<string>): string =>
  (day < RATED ? aircraftOf(leg) : (ratedFor(leg, level, types) ?? usualFor(leg))).id;

/** Three destinations that fit the day: new places first, busy ones more often, homeward shortly before an exam. */
function optionsFor({ day, from, back, hours, level, left, been, lands, types }: Ask): Airport[] {
  if (left <= 1 && from !== HOME) return [HOME];
  const near = left < HOMEWARD ? distance({ from, to: HOME }) : Infinity;
  const reach = AIRPORTS.filter((a) => a !== from && (day < RATED || ratedFor({ from, to: a }, level, types)));
  // far out with a small aircraft: then any that brings you on
  const all = (reach.length < 3 ? AIRPORTS.filter((a) => a !== from) : reach).map((to) => {
    const type = typeOf({ from, to }, day, level, types);
    const h = flightHours({ from, to, by: type });
    let w = (to === HOME ? 4 : busyOf(to)) * (been.has(to.code) ? 1 / (1 + been.get(to.code)!) : 4) * (lands.has(countryOf(to).id) ? 1 : 2);
    // an aircraft you have not flown yet
    if (!types.has(type)) w *= 12;
    if (to === back) w *= 0.05;
    if (near < Infinity && to !== HOME && distance({ from: to, to: HOME }) > near) w *= 0.02;
    // drawn by weight, always the same for the day
    return { to, h, fresh: !types.has(type), rank: chance(day + to.code) ** (1 / w) };
  });
  const want = Math.max(1, hours);
  const pick = (list: typeof all) => [...list].sort((a, b) => b.rank - a.rank);
  let fit = all.filter((x) => x.h >= want * 0.6 && x.h <= want * 1.15);
  // few airports around: a little nearer and a little farther, until there is a choice
  for (let k = 1; fit.length < 3; k++) fit = all.filter((x) => x.h >= want * 0.6 ** (k + 1) && x.h <= want * (1.15 + k * 0.1));
  const out = pick(fit)
    .slice(0, 3)
    .map((x) => x.to);
  const far = left > HOMEWARD ? pick(all.filter((x) => x.h >= LONG && x.h <= 15))[0] : null;
  if (!far) return out;
  const close = out.filter((x) => x !== far.to).slice(0, 2);
  // an aircraft new to you makes its first long flight at once
  return far.fresh || chance(`${day}far`) < LONG_OFTEN ? [far.to, ...close] : [...close, far.to];
}

export function journey(state: PlannerState, date: ISODate, plan: DayPlan | undefined = state.plans[date]): Journey {
  const old = oldFlights(state);
  const legs = [...old.legs];
  const days = [...old.days];
  const keep: Record<ISODate, string> = {};
  const chosen = state.settings.flights ?? {};
  const been = new Map<string, number>();
  const lands = new Set<string>();
  const types = new Set(legs.map((l) => aircraftOf(l).id as string));
  const visit = (a: Airport) => {
    been.set(a.code, (been.get(a.code) ?? 0) + 1);
    lands.add(countryOf(a).id);
  };
  visit(HOME);
  for (const l of legs) visit(l.to);

  const answered = (d: ISODate) => state.logs.reduce((a, l) => (l.date < d && l.mode !== 'preview' ? a + l.questions : a), 0);
  const exams = examsOf(state);
  const results = resultDays(state).filter(([d]) => d <= date);
  const ahead = results.filter(([d]) => d >= JOURNEY);
  if (ahead.at(-1)?.[0] !== date) ahead.push([date, []]);

  let at = legs.at(-1)?.to ?? HOME;
  let air: { leg: Leg; share: number } | null = null;
  let wish = old.wish;
  let today: TodayFlight | null = null;
  const land = (leg: Leg, d: ISODate) => {
    legs.push(leg);
    days.push(d);
    visit(leg.to);
    types.add(aircraftOf(leg).id);
    at = leg.to;
  };

  for (const [d, logs] of ahead) {
    const p = d === date ? plan : state.plans[d];
    const u = setsOf(logs, p);
    // a day without a plan flies with what was done
    const all = u.planned || u.extra;
    let done = Math.min(all, u.done + u.extra);
    if (!all || (!done && d !== date)) continue;
    let n = all;
    let first: TodayFlight['first'] = null;
    if (air) {
      first = { ...air, landed: done > 0 };
      n--;
      if (done) {
        done--;
        land(air.leg, d);
        air = null;
      }
    }
    const minutes = (p?.tasks ?? []).filter((t) => t.mode !== 'preview').reduce((a, t) => a + t.minutes, 0) || all * 30;
    const hours = ((minutes / 60) * n) / all;
    if (!n) {
      if (d === date) today = { leg: first!.leg, sets: 1, done: +first!.landed, share: first!.landed ? 1 : first!.share, landed: first!.landed, first, own: false, hours, options: [], reach: 0 }; // prettier-ignore
      continue;
    }
    const from: Airport = first && !first.landed ? first.leg.to : at;
    const level = d < RATED ? Infinity : levelAt(answered(d));
    const kept = AIRPORTS.find((a) => a.code === chosen[d] && a !== from);
    let options: Airport[] = [];
    if (!kept || (d === date && !done)) {
      const exam = exams.find((e) => e.from > d);
      const left = exam && daysBetween(d, exam.from) < 21 ? 1 + studyDays(state, addDays(d, 1), exam.from, HOMEWARD) : Infinity;
      options = optionsFor({ day: d, from, back: legs.at(-1)?.from, hours, level, left, been, lands, types });
      if (wish && wish !== from && left > HOMEWARD) options = [wish, ...options.filter((x) => x !== wish).slice(0, 2)];
      if (kept && !options.includes(kept)) options = [kept, ...options.slice(0, 2)];
    }
    const leg: Leg = { from, to: kept ?? options[0] };
    if (d >= RATED) leg.by = typeOf(leg, d, level, types);
    const share = done / n;
    if (done) {
      wish = null;
      if (!kept) keep[d] = leg.to.code;
      if (done >= n) land(leg, d);
      else air = { leg, share };
    }
    if (d === date) today = { leg, sets: n, done, share, landed: done >= n, first, own: true, hours, options: done ? [] : options, reach: reachOf(level) }; // prettier-ignore
  }

  const exam = exams.find((e) => e.to >= date);
  let trip: Trip | null = null;
  if (exam && exam.from > date) {
    const before = exams.filter((e) => e.to < date).at(-1)?.to ?? '';
    const flown = results.filter(([d]) => d > before && d < date).length;
    const open = (today || minutesAvailable(date, state) > 0 ? 1 : 0) + studyDays(state, addDays(date, 1), exam.from);
    if (open) trip = { exam: exam.name, date: exam.from, day: flown + 1, of: flown + open };
  }
  return { legs, days, today, trip, keep };
}
