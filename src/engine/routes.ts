/**
 * Which aircraft suits a leg, after what really flies there: Lufthansa's and Discover's long-haul schedules for winter
 * 2026/27 and summer 2026 as AeroRoutes lists them (26 March and 20 May 2026), for some routes Aerospace Global News and
 * Simple Flying, for freighters Lufthansa Cargo's press releases. The A340-300, not in the fleet here, counts as an A330.
 * Routes no source named have the type usual for their length. Two are from history: the Ju 52 flew all over Europe in the
 * 1930s, the Super Star to New York from 1958. Pure.
 */
import type { Aircraft } from './fleet';
import { distance } from './flightMap';
import { HUB_CODES, type Airport, type Leg } from './flights';

type Id = Aircraft['id'];

/** By the other airport, from Frankfurt (F) and from Munich (M), the usual type first; the later ones fly there too. */
const FLOWN = Object.fromEntries(
  (
    'EGLL F A21N A20N|LEMD F A21N A20N|LTFM F A21N A20N B77F|LTAI F A21N A20N|LCLK F A20N B77F|LLBG F A21N|HECA F A21N|OJAI F A21N|' +
    'OLBA F A21N|UBBB F A20N|' +
    'KJFK F A359 B789 A333 A346 CONI M A359 CONI|KORD F B748 B789 M A359|KIAD F A359 B748 A346 B77F M A359 A388|' +
    'KBOS F A359 B744 A333 M A388 A359|KATL F B789 A333|KMIA F B748 M A359|KDFW F B789 A333|KDEN F B789 M A359 A388|' +
    'KSFO F A359 B748 B744 M A388 A359|KLAX F B748 B789 B77F M A388 A359|KIAH F B789 B744 B77F|KSEA F A359 A333 M A359|' +
    'KDTW F B789 B77F|KMSP F A333 B77F|KLAS F A333|KMCO F A333|CYYZ F B789 A333 B744 B77F M A359|CYUL F B789 M A359|CYVR F B789|' +
    'CYHZ F A333|MMMX F B748 M A359|MDPC F A333|MROC F B789|SKBO F B789|SBGR F B748 M A359|SBGL F B789|SAEZ F B748|' +
    'FACT F B789 M A359|FAOR F B748 M A359|DNMM F A333 B789|HKJK F B789|FYWH F A333|FIMP F A333|FSIA F A333|HTKJ F A333|HTZA F A333|' +
    'GOBD F B77F|OERK F A333 A346|OMDB F A333|' +
    'VIDP F B789 A359 B77F M A388|VABB F B789 M A359 A388|VOBL F B744 M A359|VOHS F B789|VOMM F A333 B789 B77F|VTBS M A388 A359|' +
    'WSSS F B744 M A359 A35K|WMKK F B789|VVNB F B77F|ZSPD F B744 A359 B789 B77F M A359 A35K|ZBAA M A359|VHHH F B789|RKSI F B789 M A359|' +
    'RJTT F B748 M A359 A35K|RJBB M A359|UAAA F A333 B77F'
  )
    .split('|')
    .map((x) => {
      const [code, ...rest] = x.split(' ');
      const m = rest.indexOf('M');
      return [code, { F: rest.slice(1, m < 0 ? undefined : m), M: m < 0 ? [] : rest.slice(m + 1) }];
    }),
) as Record<string, { F: Id[]; M: Id[] }>;
/** What flies between two airports: from the hub of the two, else what flies to either from any hub. */
function flown({ from, to }: Leg): Id[] {
  return [to, from].flatMap((a) => {
    const other = a === to ? from : to;
    const x = FLOWN[a.code];
    if (!x) return [];
    const own = other.code === 'EDDF' ? x.F : other.code === 'EDDM' ? x.M : [];
    // the A380 is at home in Munich
    // and a freighter flies only between airports it serves
    const cargo = FLOWN[other.code];
    return own.length
      ? own
      : [...x.F, ...x.M].filter((id) => (id !== 'A388' || other.code !== 'EDDF') && (id !== 'B77F' || !!cargo?.F.includes(id)));
  });
}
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
  const real = hub || long ? flown(leg) : [];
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
