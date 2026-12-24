/**
 * The study day as a flight: every set done takes you on, the last one lands you at the next airport.
 * Days with every set done are the landings, so the route is the same on every device. Pure.
 */
import { addDays } from '../domain/dates';
import type { DayPlan, ISODate, PlannerState } from '../domain/types';
import { fullDays } from './momentum';
import { doneIds } from './setDone';

export interface Airport {
  code: string;
  city: string;
  lat: number;
  lon: number;
}

/** Code, city, latitude and longitude. */
const PORTS =
  'EDDF Frankfurt 50.0 8.5|EDDM Munich 48.4 11.8|LOWW Vienna 48.1 16.6|LSZH Zurich 47.5 8.5|LIMC Milan 45.6 8.7|LFMN Nice 43.7 7.2|LEBL Barcelona 41.3 2.1|LEPA Palma 39.6 2.7|LEMD Madrid 40.5 -3.6|LPPT Lisbon 38.8 -9.1|LPMA Madeira 32.7 -16.8|GCLP Gran Canaria 27.9 -15.4|GMMN Casablanca 33.4 -7.6|LEMG Malaga 36.7 -4.5|LFPG Paris 49.0 2.5|EGLL London 51.5 -0.5|EIDW Dublin 53.4 -6.3|EGPH Edinburgh 56.0 -3.4|BIKF Reykjavik 64.0 -22.6|ENBR Bergen 60.3 5.2|ENGM Oslo 60.2 11.1|ESSA Stockholm 59.7 17.9|EFHK Helsinki 60.3 25.0|EVRA Riga 56.9 24.0|EPWA Warsaw 52.2 21.0|LKPR Prague 50.1 14.3|LHBP Budapest 47.4 19.3|LDDU Dubrovnik 42.6 18.3|LGAV Athens 37.9 23.9|LGSR Santorini 36.4 25.5|LCLK Larnaca 34.9 33.6|HECA Cairo 30.1 31.4|OMDB Dubai 25.3 55.4|VABB Mumbai 19.1 72.9|VCBI Colombo 7.2 79.9|VRMM Malé 4.2 73.5|WSSS Singapore 1.4 104.0|WADD Bali -8.7 115.2|YSSY Sydney -33.9 151.2|NZQN Queenstown -45.0 168.7|NFFN Fiji -17.8 177.4|PHNL Honolulu 21.3 -157.9|KSFO San Francisco 37.6 -122.4|KLAS Las Vegas 36.1 -115.2|KDEN Denver 39.9 -104.7|KORD Chicago 42.0 -87.9|CYYZ Toronto 43.7 -79.6|KJFK New York 40.6 -73.8|KMIA Miami 25.8 -80.3|MUHA Havana 23.0 -82.4|SKBO Bogota 4.7 -74.1|SBGL Rio de Janeiro -22.8 -43.3|FACT Cape Town -34.0 18.6|FAOR Johannesburg -26.1 28.2|HKJK Nairobi -1.3 36.9|HTZA Zanzibar -6.2 39.2|OERK Riyadh 25.0 46.7|LTFM Istanbul 41.3 28.8|LYBE Belgrade 44.8 20.3|EDDB Berlin 52.4 13.5|EDDH Hamburg 53.6 10.0|EDDL Düsseldorf 51.3 6.8';
export const AIRPORTS: Airport[] = PORTS.split('|').map((x) => {
  const [code, ...rest] = x.split(' ');
  const lon = Number(rest.pop());
  const lat = Number(rest.pop());
  return { code, city: rest.join(' '), lat, lon };
});
const port = (i: number) => AIRPORTS[i % AIRPORTS.length];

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

export interface Leg {
  from: Airport;
  to: Airport;
}

/** The flights landed so far, the first one first. */
export function legsFlown(state: PlannerState, date: ISODate): Leg[] {
  return Array.from({ length: fullDays(state, date) }, (_, i) => ({ from: port(i), to: port(i + 1) }));
}
