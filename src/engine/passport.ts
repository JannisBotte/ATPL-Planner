/** The countries your flights have taken you to, as a passport with a stamp for each. Pure. */
import type { ISODate } from '../domain/types';
import { distance } from './flightMap';
import { AIRPORTS, type Airport, type Leg } from './flights';

export type Continent = 'Europe' | 'Africa' | 'Asia' | 'North America' | 'South America' | 'Oceania';
export interface Country {
  /** Three letters for the stamp. */
  id: string;
  name: string;
  continent: Continent;
}

const LIST: Record<Continent, string> = {
  Europe:
    'ED DEU Germany|LS CHE Switzerland|LO AUT Austria|LK CZE Czechia|EH NLD Netherlands|EB BEL Belgium|LF FRA France|LI ITA Italy|EK DNK Denmark|EP POL Poland|LH HUN Hungary|EG GBR United Kingdom|LD HRV Croatia|LE,GC ESP Spain|LP PRT Portugal|EI IRL Ireland|EN NOR Norway|ES SWE Sweden|EF FIN Finland|EV LVA Latvia|EY LTU Lithuania|EE EST Estonia|LG GRC Greece|LR ROU Romania|LB BGR Bulgaria|LY SRB Serbia|LT TUR Türkiye|LM MLT Malta|BI ISL Iceland|LC CYP Cyprus|EL LUX Luxembourg|LJ SVN Slovenia|LA ALB Albania|LQ BIH Bosnia and Herzegovina|LW MKD North Macedonia|LYTV MNE Montenegro|BK XKX Kosovo|LU MDA Moldova',
  Africa:
    'GM MAR Morocco|DT TUN Tunisia|HE EGY Egypt|FA ZAF South Africa|DN NGA Nigeria|HK KEN Kenya|FS SYC Seychelles|DA DZA Algeria|GV CPV Cape Verde|FY NAM Namibia|FV ZWE Zimbabwe|FI MUS Mauritius|HT TZA Tanzania|HA ETH Ethiopia|DG GHA Ghana|GO SEN Senegal|FN AGO Angola|HU UGA Uganda|FM MDG Madagascar',
  Asia: 'OJ JOR Jordan|UB AZE Azerbaijan|UG GEO Georgia|OM ARE United Arab Emirates|OE SAU Saudi Arabia|VI,VA,VO IND India|VR MDV Maldives|VT THA Thailand|WS SGP Singapore|ZB,ZS CHN China|VH HKG Hong Kong|RK KOR South Korea|RJ JPN Japan|WA,WI IDN Indonesia|LL ISR Israel|OL LBN Lebanon|UD ARM Armenia|OO OMN Oman|OT QAT Qatar|OB BHR Bahrain|UA KAZ Kazakhstan|UT UZB Uzbekistan|VC LKA Sri Lanka|VN NPL Nepal|VV VNM Vietnam|WM MYS Malaysia|RP PHL Philippines|RC TWN Taiwan|ZM MNG Mongolia',
  'North America':
    'KJ,KO,KI,KB,KA,KM,KD,KS,KL,PH,PA USA United States|CY CAN Canada|MM MEX Mexico|MU CUB Cuba|MD DOM Dominican Republic|MK JAM Jamaica|TB BRB Barbados|MR CRI Costa Rica|MP PAN Panama',
  'South America': 'SK COL Colombia|SB BRA Brazil|SA ARG Argentina|SP PER Peru|SC CHL Chile|SU URY Uruguay|SE ECU Ecuador',
  Oceania: 'YS,YP,YM,YB AUS Australia|NZ NZL New Zealand|NF FJI Fiji|NT PYF French Polynesia|AY PNG Papua New Guinea',
};
const BY_PREFIX = new Map<string, Country>();
export const COUNTRIES: Country[] = (Object.keys(LIST) as Continent[]).flatMap((continent) =>
  LIST[continent].split('|').map((x) => {
    const [prefixes, id, ...name] = x.split(' ');
    const c = { id, name: name.join(' '), continent };
    for (const p of prefixes.split(',')) BY_PREFIX.set(p, c);
    return c;
  }),
);
export const CONTINENTS = Object.keys(LIST) as Continent[];
export const countryOf = (a: Airport): Country => (BY_PREFIX.get(a.code) ?? BY_PREFIX.get(a.code.slice(0, 2)))!;

export interface Stamp extends Country {
  /** Airport and day of the first landing there. */
  first: Airport;
  date?: ISODate;
  landings: number;
}
export interface Passport {
  /** The first country first. */
  stamps: Stamp[];
  airports: number;
  /** Times around the Earth. */
  laps: number;
}

/** Nautical miles around the Earth. */
export const EARTH_NM = 21600;

/** The passport after these flights; `days` holds the day of each. */
export function passport(legs: Leg[], days: ISODate[] = []): Passport {
  const stamps = new Map<string, Stamp>();
  legs.forEach(({ to }, i) => {
    const c = countryOf(to);
    const s = stamps.get(c.id);
    if (s) s.landings++;
    else stamps.set(c.id, { ...c, first: to, date: days[i], landings: 1 });
  });
  return {
    stamps: [...stamps.values()],
    airports: new Set(legs.map((l) => l.to.code)).size,
    laps: legs.reduce((a, l) => a + distance(l), 0) / EARTH_NM,
  };
}

/** Airports not landed at yet. */
export const undiscovered = (legs: Leg[]): Airport[] => {
  const been = new Set(legs.map((l) => l.to.code));
  return AIRPORTS.filter((a) => !been.has(a.code));
};
