/** Time zones of the airports (IANA names), for the local time there. Pure. */
import type { Airport } from './flights';

/** By the first letters of the code, the longest match first; countries with one zone need two letters. */
const ZONES: Record<string, string> = Object.fromEntries(
  (
    'ED Europe/Berlin|LS Europe/Zurich|LO Europe/Vienna|LK Europe/Prague|EH Europe/Amsterdam|EB Europe/Brussels|LF Europe/Paris|' +
    'LI Europe/Rome|EK Europe/Copenhagen|EP Europe/Warsaw|LH Europe/Budapest|EG Europe/London|LD Europe/Zagreb|LE Europe/Madrid|' +
    'GC Atlantic/Canary|LP Europe/Lisbon|LPMA Atlantic/Madeira|EI Europe/Dublin|EN Europe/Oslo|ES Europe/Stockholm|EF Europe/Helsinki|' +
    'EV Europe/Riga|EY Europe/Vilnius|EE Europe/Tallinn|LG Europe/Athens|LR Europe/Bucharest|LB Europe/Sofia|LY Europe/Belgrade|' +
    'LT Europe/Istanbul|LM Europe/Malta|BI Atlantic/Reykjavik|LC Asia/Nicosia|GM Africa/Casablanca|DT Africa/Tunis|HE Africa/Cairo|' +
    'FA Africa/Johannesburg|DN Africa/Lagos|HK Africa/Nairobi|FS Indian/Mahe|OJ Asia/Amman|UB Asia/Baku|UG Asia/Tbilisi|OM Asia/Dubai|' +
    'OE Asia/Riyadh|V Asia/Kolkata|VR Indian/Maldives|VT Asia/Bangkok|WS Asia/Singapore|Z Asia/Shanghai|VH Asia/Hong_Kong|' +
    'RK Asia/Seoul|RJ Asia/Tokyo|WADD Asia/Makassar|K America/New_York|KORD America/Chicago|KDFW America/Chicago|KDEN America/Denver|' +
    'KSFO America/Los_Angeles|KLAX America/Los_Angeles|PH Pacific/Honolulu|CY America/Toronto|CYVR America/Vancouver|MM America/Mexico_City|' +
    'SK America/Bogota|SB America/Sao_Paulo|SA America/Argentina/Buenos_Aires|YSSY Australia/Sydney|YPPH Australia/Perth|NZ Pacific/Auckland' +
    '|EL Europe/Luxembourg|LJ Europe/Ljubljana|LPPD Atlantic/Azores|LA Europe/Tirane|LQ Europe/Sarajevo|LW Europe/Skopje' +
    '|LYTV Europe/Podgorica|BK Europe/Belgrade|LU Europe/Chisinau|DA Africa/Algiers|GV Atlantic/Cape_Verde' +
    '|FY Africa/Windhoek|FV Africa/Harare|FI Indian/Mauritius|HT Africa/Dar_es_Salaam|HA Africa/Addis_Ababa|DG Africa/Accra' +
    '|GO Africa/Dakar|FN Africa/Luanda|HU Africa/Kampala|FM Indian/Antananarivo|LL Asia/Jerusalem|OL Asia/Beirut' +
    '|UD Asia/Yerevan|OO Asia/Muscat|OT Asia/Qatar|OB Asia/Bahrain|UA Asia/Almaty|UT Asia/Tashkent|VCBI Asia/Colombo' +
    '|VNKT Asia/Kathmandu|VVTS Asia/Ho_Chi_Minh|VVNB Asia/Ho_Chi_Minh|WM Asia/Kuala_Lumpur|WI Asia/Jakarta|RP Asia/Manila' +
    '|RC Asia/Taipei|ZMCK Asia/Ulaanbaatar|KSEA America/Los_Angeles|KLAS America/Los_Angeles|KIAH America/Chicago' +
    '|KMSP America/Chicago|PA America/Anchorage|CYYC America/Edmonton|CYHZ America/Halifax|MMUN America/Cancun' +
    '|MU America/Havana|MD America/Santo_Domingo|MK America/Jamaica|TB America/Barbados|MR America/Costa_Rica' +
    '|MP America/Panama|SC America/Santiago|SU America/Montevideo|SE America/Guayaquil|SBRF America/Recife' +
    '|YM Australia/Melbourne|YB Australia/Brisbane|NF Pacific/Fiji|NT Pacific/Tahiti|AY Pacific/Port_Moresby|SP America/Lima'
  )
    .split('|')
    .map((x) => x.split(' ')),
);

export function zoneOf({ code }: Airport): string {
  for (let n = 4; n; n--) if (ZONES[code.slice(0, n)]) return ZONES[code.slice(0, n)];
  return 'UTC';
}
