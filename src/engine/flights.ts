/**
 * The study day as a flight: every set done takes the aircraft on, the last one lands it at the next airport.
 * Days with every set done are the landings, so the route is the same on every device. Pure.
 */
import { addDays } from '../domain/dates';
import type { DayPlan, ISODate, PlannerState } from '../domain/types';
import { fullDays } from './momentum';
import { doneIds } from './setDone';

export interface Airport {
  code: string;
  city: string;
}

const PORTS =
  'EDDF Frankfurt|EDDM Munich|LOWW Vienna|LSZH Zurich|LIMC Milan|LFMN Nice|LEBL Barcelona|LEPA Palma|LEMD Madrid|LPPT Lisbon|LPMA Madeira|GCLP Gran Canaria|GMMN Casablanca|LEMG Malaga|LFPG Paris|EGLL London|EIDW Dublin|EGPH Edinburgh|BIKF Reykjavik|ENBR Bergen|ENGM Oslo|ESSA Stockholm|EFHK Helsinki|EVRA Riga|EPWA Warsaw|LKPR Prague|LHBP Budapest|LDDU Dubrovnik|LGAV Athens|LGSR Santorini|LCLK Larnaca|HECA Cairo|OMDB Dubai|VABB Mumbai|VCBI Colombo|VRMM Malé|WSSS Singapore|WADD Bali|YSSY Sydney|NZQN Queenstown|NFFN Fiji|PHNL Honolulu|KSFO San Francisco|KLAS Las Vegas|KDEN Denver|KORD Chicago|CYYZ Toronto|KJFK New York|KMIA Miami|MUHA Havana|SKBO Bogota|SBGL Rio de Janeiro|FACT Cape Town|FAOR Johannesburg|HKJK Nairobi|HTZA Zanzibar|OERK Riyadh|LTFM Istanbul|LYBE Belgrade|EDDB Berlin|EDDH Hamburg|EDDL Düsseldorf';
export const AIRPORTS: Airport[] = PORTS.split('|').map((x) => ({ code: x.slice(0, 4), city: x.slice(5) }));
const port = (i: number) => AIRPORTS[i % AIRPORTS.length];

export type AircraftKind = 'single' | 'twin' | 'turboprop' | 'regional' | 'airliner' | 'longhaul';
export const AIRCRAFT: Record<AircraftKind, string> = {
  single: 'Single-engine trainer',
  twin: 'Light twin',
  turboprop: 'Turboprop',
  regional: 'Regional jet',
  airliner: 'Airliner',
  longhaul: 'Long-haul jet',
};

/** The aircraft you fly at a rank (1 for the first): bigger as you climb. */
export const aircraftOf = (level: number): AircraftKind =>
  level >= 11 ? 'longhaul' : level >= 9 ? 'airliner' : level >= 8 ? 'regional' : level >= 7 ? 'turboprop' : level >= 4 ? 'twin' : 'single';

export interface Flight {
  /** 1 for the first. */
  no: number;
  from: Airport;
  to: Airport;
  sets: number;
  done: number;
}

/** Today's flight, or none on a day without sets. A day left unfinished flies to the same airport the next day. */
export function flightOf(state: PlannerState, plan: DayPlan): Flight | null {
  if (!plan.tasks.length) return null;
  const landed = fullDays(state, addDays(plan.date, -1));
  return {
    no: landed + 1,
    from: port(landed),
    to: port(landed + 1),
    sets: plan.tasks.length,
    done: doneIds(state.logs, plan.date, plan.tasks).size,
  };
}

/** The airports reached so far, the latest first. */
export function reached(state: PlannerState, date: ISODate): Airport[] {
  return Array.from({ length: Math.min(fullDays(state, date), AIRPORTS.length) }, (_, i) => port(i + 1)).reverse();
}
