/**
 * Which aircraft suits a leg, after what really flies there: the schedules of Lufthansa, Discover and Lufthansa Cargo for
 * summer 2026 and winter 2026/27 as far as found (AeroRoutes, Aerospace Global News, Simple Flying, the airlines' press
 * releases), the usual type first. Routes no source named have the type usual for their length. Two are from history: the
 * Ju 52 flew all over Europe in the 1930s, the Super Star to New York from 1958. Pure.
 */
import type { Aircraft } from './fleet';
import { distance } from './flightMap';
import { HUB_CODES, type Airport, type Leg } from './flights';

type Id = Aircraft['id'];

/** From and to Frankfurt or Munich, by the other airport. */
const FLOWN: Record<string, Id[]> = Object.fromEntries(
  (
    'EDDB A20N|EDDH A20N|' +
    // the busy or far ones of the short and medium routes
    'EGLL A21N A20N|LEMD A21N A20N|LTFM A21N A20N B77F|LCLK A20N B77F|LTAI A21N A20N|LLBG A21N|HECA A21N|OJAI A21N|OLBA A21N|UBBB A20N|' +
    'KJFK B789 A333 A346 CONI|KORD B748 A359|KIAD A359 B748 A346 B77F|KBOS B744 A333|KATL B789 B748|KMIA B748|KDFW B789 A333|KDEN A388 A359|' +
    'KSFO A388 B748|KLAX A388 B748 B77F|KIAH B744 B77F|KSEA A359 A333|KDTW A333 B77F|KMSP A333 B77F|CYYZ B789 B744 B77F|CYUL B789|CYVR B744|' +
    'MMMX B748|SKBO B789|SBGR B748 A359|SBGL B789|SAEZ B748|KLAS A333|KMCO A333|MROC A333|' +
    'FACT A359 B789|FAOR B748|DNMM A333|HKJK A333|FYWH A333|FIMP A333|GOBD B77F|OERK A333 A346|' +
    'VIDP A388 B789 B77F|VABB B789 A388|VOBL B744 A359|VOHS B789|VOMM A333 B77F|VTBS A388|WSSS B744 A359 A35K|WMKK B789|VVNB B77F|' +
    'ZSPD A359 B789 A35K B77F|ZBAA A359|VHHH B789|RKSI A359|RJTT B748 A359 A35K|RJBB A359|UAAA A333 B77F'
  )
    .split('|')
    .map((x) => x.split(' '))
    .map(([code, ...ids]) => [code, ids as Id[]]),
);
/** No longer flown: the first time only, then the types of today. */
export const PAST: Id[] = ['JU52', 'CONI', 'A346'];

/** Everywhere else by distance: each up to so many nautical miles, as airlines use it, not as far as its tanks reach. */
const LADDER: [Id, number][] = [
  ['AT76', 300],
  ['A20N', 2000],
  ['A21N', 2500],
  ['A333', 5000],
  ['B789', 7000],
  ['A359', Infinity],
];
/** Up to here a first flight in one of the slow ones; the turboprop gets a little farther. */
const [HOP, REGIONAL] = [500, 800];
const SHORT: Id[] = ['A20N', 'A21N'];
/** From here on it is long haul: then the types of a far airport also fly to it from elsewhere. */
const FAR = 2000;
const inEurope = ({ lat, lon }: Airport) => lat > 35 && lon > -11 && lon < 30;

/** The types that suit a leg, the usual one first; the last ones only for a first flight on them (`once`). */
export function typesFor(leg: Leg): { usual: Id[]; once: Id[] } {
  const far = distance(leg);
  const hub = HUB_CODES.includes(leg.from.code) || HUB_CODES.includes(leg.to.code);
  const long = far > FAR;
  const real = hub || long ? [...(FLOWN[leg.to.code] ?? []), ...(FLOWN[leg.from.code] ?? [])] : [];
  // to a far airport from elsewhere: not with a type for the short routes
  const fit = hub ? real : real.filter((id) => !SHORT.includes(id));
  // at most one step up: no long-haul aircraft on a short hop
  const steps = LADDER.filter(([, most]) => far <= most).map(([id]) => id);
  const all = [...new Set([...fit, ...(long ? steps : steps.slice(0, 2))])];
  const hop: Id[] = [];
  if (far <= REGIONAL) hop.push('AT76');
  if (far <= HOP) hop.push('SR20');
  if (far <= HOP && inEurope(leg.from) && inEurope(leg.to)) hop.push('JU52');
  return { usual: all.filter((id) => !PAST.includes(id)), once: [...all.filter((id) => PAST.includes(id)), ...hop] };
}

/** How far a rank's aircraft take you: up to there one of them suits any leg. */
export const reachWith = (ids: Id[]) => Math.max(0, ...LADDER.filter(([id]) => ids.includes(id)).map(([, most]) => most));
