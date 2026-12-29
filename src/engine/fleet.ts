/**
 * The aircraft of your flights: which type flies a leg, which ones you have flown, and the numbers of a flight on the
 * way (level, track, distance to go). Pure.
 */
import { blockHours, distance } from './flightMap';
import { HUB_CODES, type Leg } from './flights';
import { legNav } from './legNav';
import { reachWith, typesFor } from './routes';

export interface Aircraft {
  id: 'SR20' | 'AT76' | 'A20N' | 'A333' | 'B748' | 'A359' | 'A388' | 'A21N' | 'B789' | 'A346' | 'B77F' | 'A35K' | 'JU52' | 'CONI' | 'B744';
  name: string;
  /** Metres and tonnes, from the makers' data sheets. */
  span: number;
  length: number;
  mtow: number;
  /** You fly it from this rank on (1 is Cadet). */
  rank: number;
  /** How far it flies without a stop, in nautical miles, rounded. */
  range: number;
  /** On flights from before RATED: legs up to this many nautical miles, the smallest type that can. */
  upTo: number;
  /** On flights from before RATED: to and from these airports whatever the distance, and nowhere else. */
  only?: string[];
  /** Highest cruising level, in thousands of feet, eastbound; westbound one lower. */
  level: number;
  /** Knots on the way, for those slower than a jet. */
  knots?: number;
  /** What it is painted like, for the hangar. */
  livery: string;
}
export const FLEET: Aircraft[] = [
  // where every cadet starts: on legs of any kind, but only when the rank decides (`ratedFor`)
  {
    id: 'SR20',
    rank: 1,
    range: 620,
    name: 'Cirrus SR20',
    span: 11.68,
    length: 7.92,
    mtow: 1.4,
    upTo: 0,
    level: 9,
    knots: 145,
    livery: 'Training aircraft',
  },
  {
    id: 'AT76',
    rank: 2,
    range: 825,
    name: 'ATR 72-600',
    span: 27.05,
    length: 27.17,
    mtow: 23,
    upTo: 300,
    level: 21,
    knots: 270,
    livery: 'Lufthansa Regional, as Contact Air flew it',
  },
  {
    id: 'A20N',
    rank: 2,
    range: 3400,
    name: 'Airbus A320neo',
    span: 35.8,
    length: 37.57,
    mtow: 79,
    upTo: 2000,
    level: 37,
    livery: 'Lufthansa',
  },
  {
    id: 'A333',
    rank: 4,
    range: 6300,
    name: 'Airbus A330-300',
    span: 60.3,
    length: 63.66,
    mtow: 242,
    upTo: 3900,
    level: 39,
    livery: 'Discover Airlines',
  },
  {
    id: 'B748',
    rank: 7,
    range: 7700,
    name: 'Boeing 747-8',
    span: 68.4,
    length: 76.3,
    mtow: 447.7,
    upTo: 5000,
    level: 37,
    livery: 'Lufthansa',
  },
  {
    id: 'A359',
    rank: 7,
    range: 8300,
    name: 'Airbus A350-900',
    span: 64.75,
    length: 66.8,
    mtow: 283,
    upTo: Infinity,
    level: 41,
    livery: 'Lufthansa',
  },
  // the long legs Lufthansa flies with it from Munich (winter 2025/26, summer 2026)
  {
    id: 'A388',
    rank: 8,
    range: 8000,
    name: 'Airbus A380-800',
    span: 79.75,
    length: 72.72,
    mtow: 575,
    upTo: 0,
    only: ['VTBS', 'VIDP', 'VABB', 'KLAX', 'KSFO'],
    level: 39,
    livery: 'Lufthansa, 100 years',
  },
  {
    id: 'A21N',
    rank: 3,
    range: 4000,
    name: 'Airbus A321neo',
    span: 35.8,
    length: 44.51,
    mtow: 97,
    upTo: 0,
    only: ['LTFM', 'LEMD', 'EGLL', 'LLBG', 'HECA', 'LTAI'],
    level: 37,
    livery: 'Lufthansa',
  },
  {
    id: 'B789',
    rank: 5,
    range: 7600,
    name: 'Boeing 787-9',
    span: 60.12,
    length: 62.81,
    mtow: 254,
    upTo: 0,
    only: ['CYYZ', 'CYUL', 'KDFW', 'KIAH', 'SKBO', 'VOHS'],
    level: 41,
    livery: 'Lufthansa',
  },
  // retired in 2026; its last flight on the schedule came from Washington
  {
    id: 'A346',
    rank: 6,
    range: 7500,
    name: 'Airbus A340-600',
    span: 63.45,
    length: 75.36,
    mtow: 368,
    upTo: 0,
    only: ['KIAD', 'DNMM', 'FYWH', 'RPLL'],
    level: 39,
    livery: 'Lufthansa, until 2026',
  },
  {
    id: 'B77F',
    rank: 6,
    range: 4900,
    name: 'Boeing 777F',
    span: 64.8,
    length: 63.73,
    mtow: 347.8,
    upTo: 0,
    only: ['UAAA', 'GOBD', 'VOMM', 'VVNB', 'KDTW'],
    level: 39,
    livery: 'Lufthansa Cargo',
  },
  // new in the fleet since November 2026, from Munich to these first
  {
    id: 'A35K',
    rank: 9,
    range: 8700,
    name: 'Airbus A350-1000',
    span: 64.75,
    length: 73.79,
    mtow: 319,
    upTo: 0,
    only: ['RJTT', 'ZSPD', 'WSSS'],
    level: 41,
    livery: 'Lufthansa, 100 years, as D-AIFA “Deutschland”',
  },
  // the old lady of the museum; low, as its cabin has no pressure
  {
    id: 'JU52',
    rank: 1,
    range: 540,
    name: 'Junkers Ju 52/3m',
    span: 29.25,
    length: 18.9,
    mtow: 10.5,
    upTo: 0,
    only: ['EDDB', 'EDDH'],
    level: 10,
    knots: 100,
    livery: 'Lufthansa, as D-AQUI',
  },
  // from 1957 the way across the Atlantic without a stop, up to 17 hours
  {
    id: 'CONI',
    rank: 5,
    range: 5300,
    name: 'Lockheed L-1649A Super Star',
    span: 45.72,
    length: 35.41,
    mtow: 72.6,
    upTo: 0,
    only: ['KJFK'],
    level: 23,
    knots: 260,
    livery: 'Lufthansa, 1957',
  },
  // the older jumbo, 1989 to today
  {
    id: 'B744',
    rank: 6,
    range: 7200,
    name: 'Boeing 747-400',
    span: 64.44,
    length: 70.66,
    mtow: 396.9,
    upTo: 0,
    only: ['ZBAA', 'RKSI', 'VHHH'],
    level: 39,
    livery: 'Lufthansa',
  },
];
/** The aircraft that flew a leg; for those from before your rank chose it, as it was then. */
export function aircraftOf(leg: Leg): Aircraft {
  const said = leg.by && FLEET.find((x) => x.id === leg.by);
  if (said) return said;
  const [out, home] = HUB_CODES.includes(leg.from.code) ? [leg.to, leg.from] : [leg.from, leg.to];
  const own = HUB_CODES.includes(home.code) && FLEET.find((x) => x.only?.includes(out.code));
  if (own) return own;
  const far = distance(leg);
  return FLEET.find((x) => far <= x.upTo)!;
}
/**
 * The aircraft of a leg among those your rank lets you fly, as airlines really use them (routes.ts): one you never flew
 * goes first, the largest before the others, then the usual one of the route. Null when none of yours suits it.
 */
export function ratedFor(leg: Leg, level: number, flown: Set<string>): Aircraft | null {
  const far = distance(leg);
  const { usual, once } = typesFor(leg);
  const mine = (ids: Aircraft['id'][]) => ids.map((id) => FLEET.find((x) => x.id === id)!).filter((x) => x.rank <= level && far <= x.range);
  const fresh = mine([...usual, ...once])
    .filter((x) => !flown.has(x.id))
    .sort((a, b) => b.rank - a.rank)[0];
  // the first rank has only small ones: they fly wherever they reach
  return fresh ?? mine(usual)[0] ?? (level === 1 && far <= FLEET[0].range ? FLEET[0] : null);
}
/** The usual aircraft of a leg today, whatever your rank; the one with the longest legs where none reaches. */
export const usualFor = (leg: Leg): Aircraft =>
  ratedFor(leg, Infinity, new Set(FLEET.map((x) => x.id))) ?? FLEET.find((x) => x.id === 'A359')!;
/** How far the aircraft of a rank take you, in nautical miles; as far as you like with the largest. */
export function reachOf(level: number): number {
  const mine = FLEET.filter((x) => x.rank <= level);
  return level === 1 ? Math.max(...mine.filter((x) => !x.only).map((x) => x.range)) : Math.min(8300, reachWith(mine.map((x) => x.id)));
}

/** Hours of a leg in the aircraft that flies it. */
export const flightHours = (leg: Leg) => blockHours(leg, aircraftOf(leg).knots);

/** ICAO wake turbulence category by maximum take-off mass (the A380 alone is Super). */
export const wakeOf = ({ id, mtow }: Aircraft) => (id === 'A388' ? 'Super' : mtow >= 136 ? 'Heavy' : mtow > 7 ? 'Medium' : 'Light');
/** ICAO Annex 14 aerodrome reference code letter by wingspan. */
export const codeLetter = ({ span }: Aircraft) => 'ABCDEF'[[15, 24, 36, 52, 65, 80].findIndex((x) => span < x)];

export interface Flown {
  type: Aircraft;
  flights: number;
  hours: number;
}
/** Every type of the fleet with your flights on it. */
export function hangar(legs: Leg[]): Flown[] {
  const all = FLEET.map((type) => ({ type, flights: 0, hours: 0 }));
  for (const leg of legs) {
    const x = all[FLEET.indexOf(aircraftOf(leg))];
    x.flights++;
    x.hours += flightHours(leg);
  }
  return all;
}

/** Feet gained per mile in the climb; on the way down three miles for every thousand feet, the rule of thumb. */
const [CLIMB, DESCENT] = [330, 1000 / 3];
/** The numbers of a flight, `k` (0 to 1) of the way along: true track, miles to go and height in feet. */
export function enroute(leg: Leg, k: number): { track: number; toGo: number; feet: number } {
  const all = distance(leg);
  const { track } = legNav(leg);
  const cruise = (aircraftOf(leg).level - (track >= 180 ? 1 : 0)) * 1000;
  return { track: track % 360, toGo: all * (1 - k), feet: Math.max(0, Math.min(cruise, all * k * CLIMB, all * (1 - k) * DESCENT)) };
}
/** As it is said: a flight level from 6000 ft on, below it feet in hundreds. */
export const heightText = (feet: number) =>
  feet >= 6000
    ? `FL ${String(Math.round(feet / 1000) * 10).padStart(3, '0')}`
    : `${(Math.round(feet / 100) * 100).toLocaleString('en-GB')} ft`;
