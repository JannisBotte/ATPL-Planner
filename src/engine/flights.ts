/**
 * Your sets as flights: every set done is a leg in the roster of an airline crew. The network grows like a career:
 * short hops from Frankfurt first, then all of Europe, then long haul, out and back from the hubs, busy routes more
 * often. The roster is always the same, so the network is the same on every device. Pure.
 */
import type { DayPlan, FlightRequest, ISODate, PlannerState, ResultLog } from '../domain/types';
import { setDone } from './setDone';

export interface Airport {
  code: string;
  city: string;
  lat: number;
  lon: number;
}
interface Place extends Airport {
  /** Hubs with flights there: F Frankfurt, M Munich, Z Zurich. */
  hubs: string;
  /** 1 short hops, 2 the rest of Europe, 3 medium, 4 long haul, 5 only by way of a long-haul airport. */
  tier: number;
  /** How busy it is compared with the others. */
  busy: number;
}

/** Code, city, position (OurAirports, public domain), then hubs, tier and how busy it is. */
const PORTS =
  'EDDF Frankfurt 50.03 8.56 -00|EDDM Munich 48.35 11.79 FZ14|LSZH Zurich 47.46 8.55 FM13|EDDB Berlin 52.36 13.50 FMZ13|EDDH Hamburg 53.63 9.99 FMZ13|EDDL Düsseldorf 51.29 6.77 MZ12|LOWW Vienna 48.11 16.57 FMZ13|LKPR Prague 50.10 14.26 FMZ12|EHAM Amsterdam 52.31 4.76 FMZ13|EBBR Brussels 50.90 4.48 FMZ12|LFPG Paris 49.01 2.55 FMZ13|LIMC Milan 45.63 8.73 FMZ12|EKCH Copenhagen 55.62 12.66 FMZ12|EPWA Warsaw 52.17 20.97 FMZ12|LHBP Budapest 47.43 19.26 FMZ12|EGLL London 51.47 -0.46 FMZ14|LSGG Geneva 46.24 6.11 FM12|LDZA Zagreb 45.74 16.07 FM11|LFLL Lyon 45.73 5.09 FM11|LIPZ Venice 45.51 12.35 FM12|EPKK Krakow 50.08 19.78 FMZ11|LFMN Nice 43.66 7.22 FMZ12|LEBL Barcelona 41.30 2.08 FMZ23|LEMD Madrid 40.49 -3.57 FMZ23|LPPT Lisbon 38.78 -9.14 FMZ23|LEPA Palma 39.55 2.74 FMZ22|LIRF Rome 41.80 12.25 FMZ23|EIDW Dublin 53.43 -6.26 FMZ22|EGPH Edinburgh 55.95 -3.37 FM21|EGCC Manchester 53.35 -2.28 FMZ21|ENGM Oslo 60.19 11.10 FMZ22|ENBR Bergen 60.29 5.22 F21|ESSA Stockholm 59.65 17.93 FMZ22|EFHK Helsinki 60.32 24.96 FMZ22|EVRA Riga 56.92 23.97 FM21|EYVI Vilnius 54.63 25.29 F21|EETN Tallinn 59.41 24.83 FM21|LGAV Athens 37.94 23.94 FMZ23|LGIR Heraklion 35.34 25.18 FMZ21|LROP Bucharest 44.57 26.10 FM22|LBSF Sofia 42.70 23.42 FM21|LYBE Belgrade 44.82 20.31 FMZ21|LDDU Dubrovnik 42.56 18.27 FMZ21|LDSP Split 43.54 16.30 FMZ21|LEMG Malaga 36.68 -4.50 FMZ22|LEVC Valencia 39.49 -0.48 FMZ21|LPPR Porto 41.25 -8.68 FMZ22|LIRN Naples 40.89 14.29 FMZ21|LICC Catania 37.47 15.07 FMZ21|LTFM Istanbul 41.27 28.73 FMZ22|LMML Malta 35.85 14.49 FMZ21|BIKF Reykjavik 63.99 -22.61 FMZ21|GCLP Gran Canaria 27.93 -15.39 FMZ31|LPMA Madeira 32.70 -16.77 FMZ31|GMMN Casablanca 33.37 -7.59 F31|GMMX Marrakesh 31.60 -8.04 FMZ31|DTTA Tunis 36.85 10.23 FM31|HECA Cairo 30.11 31.40 FMZ32|LCLK Larnaca 34.88 33.62 FMZ31|OJAI Amman 31.72 35.99 F31|UBBB Baku 40.47 50.05 F31|UGTB Tbilisi 41.67 44.95 M31|KJFK New York 40.64 -73.78 FMZ44|KORD Chicago 41.98 -87.90 FMZ43|KIAD Washington 38.94 -77.46 FMZ42|KBOS Boston 42.36 -71.01 FMZ42|KATL Atlanta 33.64 -84.43 F41|KMIA Miami 25.80 -80.29 FMZ42|KDFW Dallas 32.90 -97.04 F41|KDEN Denver 39.86 -104.67 FM41|KSFO San Francisco 37.62 -122.37 FMZ43|KLAX Los Angeles 33.94 -118.41 FMZ42|CYYZ Toronto 43.68 -79.63 FMZ42|CYUL Montreal 45.47 -73.74 FMZ41|CYVR Vancouver 49.19 -123.18 FM41|MMMX Mexico City 19.44 -99.07 FM42|SKBO Bogota 4.70 -74.15 F41|SBGR São Paulo -23.43 -46.47 FMZ42|SBGL Rio de Janeiro -22.81 -43.25 F41|SAEZ Buenos Aires -34.82 -58.54 FZ41|FACT Cape Town -33.97 18.60 FMZ42|FAOR Johannesburg -26.14 28.25 FMZ42|DNMM Lagos 6.58 3.32 F41|HKJK Nairobi -1.32 36.93 FZ41|FSIA Seychelles -4.67 55.52 F41|OMDB Dubai 25.25 55.37 FMZ42|OERK Riyadh 24.96 46.70 F41|VIDP Delhi 28.56 77.10 FMZ42|VABB Mumbai 19.09 72.87 FMZ42|VOBL Bangalore 13.20 77.71 FM41|VRMM Malé 4.19 73.53 FZ41|VTBS Bangkok 13.68 100.75 FMZ42|WSSS Singapore 1.35 103.99 FMZ43|ZBAA Beijing 40.08 116.60 FM41|ZSPD Shanghai 31.14 121.81 FMZ42|VHHH Hong Kong 22.31 113.91 FMZ42|RKSI Seoul 37.47 126.45 FMZ42|RJTT Tokyo 35.55 139.79 FMZ43|RJBB Osaka 34.43 135.24 M41|YSSY Sydney -33.95 151.18 -50|YPPH Perth -31.94 115.97 -50|NZAA Auckland -37.01 174.79 -50|PHNL Honolulu 21.32 -157.93 -50|WADD Bali -8.75 115.17 -50';
const PLACES: Place[] = PORTS.split('|').map((x) => {
  const [code, ...rest] = x.split(' ');
  const [, hubs, tier, busy] = /^([FMZ-]+)(\d)(\d)$/.exec(rest.pop()!)!;
  const lon = Number(rest.pop());
  const lat = Number(rest.pop());
  return { code, city: rest.join(' '), lat, lon, hubs, tier: +tier, busy: +busy };
});
export const AIRPORTS: Airport[] = PLACES;
const place = (code: string) => PLACES.find((p) => p.code === code)!;
const HUBS = { F: place('EDDF'), M: place('EDDM'), Z: place('LSZH') };
type Hub = keyof typeof HUBS;
export const HUB_CODES = Object.values(HUBS).map((h) => h.code);
/** Where a crew sometimes goes on to before it flies home. */
const ONWARD: Record<string, string[]> = { WSSS: ['YSSY', 'WADD', 'NZAA', 'YPPH'], KSFO: ['PHNL'] };

export interface Leg {
  from: Airport;
  to: Airport;
}

/** An airport only reached by way of another one: that one. */
const viaOf = (code: string) => Object.keys(ONWARD).find((k) => ONWARD[k].includes(code));

/** The endless roster, one round trip after the other; a destination you chose comes as the next round after it was chosen. */
function* rounds(requests: FlightRequest[]): Generator<Leg> {
  const wishes = requests.filter((r) => PLACES.some((p) => p.code === r.to));
  let seed = 20261224;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const been = new Map<string, number>();
  let hub: Hub = 'F';
  let flown = 0;
  let onward = 0;
  for (let round = 1; ; round++) {
    while (wishes.length && wishes[0].at <= flown) {
      const to = place(wishes.shift()!.to);
      if (to === HUBS[hub]) continue;
      been.set(to.code, (been.get(to.code) ?? 0) + 1);
      const via = viaOf(to.code);
      const trip = via ? [HUBS[hub], place(via), to, place(via), HUBS[hub]] : [HUBS[hub], to, HUBS[hub]];
      for (let i = 1; i < trip.length; i++) {
        flown++;
        yield { from: trip[i - 1], to: trip[i] };
      }
    }
    const far = flown >= 60 && round % 4 === 0;
    const most = flown < 12 ? 1 : flown < 36 ? 2 : 3;
    const open = PLACES.filter((p) => p.hubs.includes(hub) && (far ? p.tier === 4 : p.tier <= most));
    // busy airports often, but new ones before the same ones again
    const weight = (p: Place) => p.busy / (1 + 1.5 * (been.get(p.code) ?? 0));
    let pick = rnd() * open.reduce((a, p) => a + weight(p), 0);
    const to = open.find((p) => (pick -= weight(p)) <= 0) ?? open[open.length - 1];
    const seen = been.get(to.code) ?? 0;
    been.set(to.code, seen + 1);
    const stops: Place[] = [HUBS[hub], to];
    const on = ONWARD[to.code];
    if (on && seen > 0) stops.push(place(on[onward++ % on.length]), to);
    // now and then home by another hub, and the next flights start there; a flight to a hub ends the round there
    const other = (Object.keys(HUBS) as Hub[]).find((h) => HUBS[h] === to);
    const next: Hub[] = (['F', 'M', 'Z'] as Hub[]).filter((h) => h !== hub && to.hubs.includes(h));
    if (other) hub = other;
    else {
      if (next.length && rnd() < 0.2) hub = next[Math.floor(rnd() * next.length)];
      stops.push(HUBS[hub]);
    }
    for (let i = 1; i < stops.length; i++) {
      flown++;
      yield { from: stops[i - 1], to: stops[i] };
    }
  }
}
/** The roster drawn so far, for the last few sets of requests asked for. */
const drawn = new Map<string, { source: Generator<Leg>; known: Leg[] }>();
/** The first `n` legs of the roster, with the destinations you chose. */
export function roster(n: number, requests: FlightRequest[] = []): Leg[] {
  const key = requests.map((r) => `${r.to}${r.at}`).join();
  let r = drawn.get(key);
  if (!r) {
    if (drawn.size > 4) drawn.clear();
    drawn.set(key, (r = { source: rounds(requests), known: [] }));
  }
  while (r.known.length < n) r.known.push(r.source.next().value);
  return r.known.slice(0, n);
}
const wishesOf = (state: PlannerState) => state.settings.motivation?.requests ?? [];

/** Results outside a set count as one from this many questions. */
const LEAST = 5;

/** Sets done on a day: planned ones that are done, extra ones, and results of their own. */
function setsOf(logs: ResultLog[], plan: DayPlan | undefined): number {
  let n = 0;
  const sets = new Map<string, ResultLog[]>();
  for (const l of logs)
    if (l.taskId) sets.set(l.taskId, [...(sets.get(l.taskId) ?? []), l]);
    else if (l.questions >= LEAST) n++;
  for (const [id, own] of sets) {
    const task = plan?.tasks.find((t) => t.id === id);
    if (task ? setDone(task, own) : own.reduce((a, l) => a + l.questions, 0) >= LEAST) n++;
  }
  return n;
}

/** Sets done on each day with results, of the days asked for, the first day first. */
function setsPerDay(state: PlannerState, until: (d: ISODate) => boolean): [ISODate, number][] {
  const days = new Map<ISODate, ResultLog[]>();
  for (const l of state.logs)
    if (l.mode !== 'preview' && l.questions > 0 && until(l.date)) {
      const day = days.get(l.date);
      if (day) day.push(l);
      else days.set(l.date, [l]);
    }
  return [...days].sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, logs]) => [d, setsOf(logs, state.plans[d])]);
}
const setsUntil = (state: PlannerState, until: (d: ISODate) => boolean) => setsPerDay(state, until).reduce((a, [, x]) => a + x, 0);

export interface Flight {
  /** The airports of the day: where it starts, then one per set. */
  stops: Airport[];
  sets: number;
  done: number;
}

/** Today's flights, one per set, or none on a day without sets. Tomorrow starts where today ended. */
export function flightOf(state: PlannerState, plan: DayPlan): Flight | null {
  const before = setsUntil(state, (d) => d < plan.date);
  const logs = state.logs.filter((l) => l.date === plan.date && l.mode !== 'preview' && l.questions > 0);
  const done = setsOf(logs, plan);
  const open = plan.tasks.filter(
    (t) =>
      !setDone(
        t,
        logs.filter((l) => l.taskId === t.id),
      ),
  ).length;
  if (!done && !open) return null;
  const legs = roster(before + done + open, wishesOf(state)).slice(before);
  return { stops: [legs[0].from, ...legs.map((l) => l.to)], sets: legs.length, done };
}

/** The flights flown so far, the first one first. */
export const legsFlown = (state: PlannerState, date: ISODate): Leg[] =>
  roster(
    setsUntil(state, (d) => d <= date),
    wishesOf(state),
  );
/** The day of each flight flown, in the same order. */
export const flightDays = (state: PlannerState, date: ISODate): ISODate[] =>
  setsPerDay(state, (d) => d <= date).flatMap(([d, sets]) => Array<ISODate>(sets).fill(d));

/** How many more flights until you land at the last destination you chose, or null once you have (or chose none). */
export function flightsTo(state: PlannerState, flown: number): { to: Airport; left: number } | null {
  const last = wishesOf(state).at(-1);
  const to = last && PLACES.find((p) => p.code === last.to);
  if (!last || !to) return null;
  // the round you were on, then out to it; other choices still ahead of it come first
  const legs = roster(Math.max(flown, last.at) + 40, wishesOf(state));
  const i = legs.findIndex((l, k) => k >= last.at && l.to === to);
  return i >= flown ? { to, left: i + 1 - flown } : null;
}

/** Whether you may choose the next destination: a day with every planned set done since you last chose, and that trip flown. */
export function mayChoose(state: PlannerState, fullDays: number, flown: number): boolean {
  const last = wishesOf(state).at(-1);
  return fullDays > (last?.full ?? 0) && !flightsTo(state, flown);
}
