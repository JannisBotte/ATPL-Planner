/**
 * What kind of question is on screen: one you work out with numbers, or one that needs a chart, table or annex. Read from
 * the question ATPLQ just loaded, used at once and not kept: no text is stored or sent. In doubt it says nothing, as a
 * category full of wrong entries is worth less than one that misses a few. Pure.
 */
import { BOOKMARK_CATEGORIES } from '../../src/engine/bookmarks';

export type Kind = 'calc' | 'chart';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const plain = (v: unknown) =>
  typeof v === 'string'
    ? v
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&deg;/g, '°')
        .replace(/&#?\w+;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    : '';

const NUMBER = /\d+(?:[ .,:']\d+)*/g;
/** What may stand beside the figures of an answer: units, directions, short names of values. */
const UNITS =
  /^(kt|kts|knots?|nm|nautical|miles?|km|m|metres?|meters?|ft|feet|cm|mm|in|inch|inches|kg|lbs?|pounds?|tonnes?|t|l|ltr|litres?|liters?|usg|us|imp|gal|gallons?|hpa|mb|mbar|inhg|psi|degrees?|deg|c|k|min|mins|minutes?|h|hr|hrs|hours?|s|sec|secs|seconds?|fpm|mach|mac|utc|z|lmt|st|lt|n|e|w|ne|nw|se|sw|north|south|east|west|true|magnetic|compass|left|right|port|starboard|fwd|aft|forward|behind|ahead|up|down|and|or|approximately|approx|about|fl|tas|ias|cas|gs|hdg|track|wca|tow|lm|zfm|cg|fuel|time|distance|d|x|per|of)$/i;

/** An answer that is a value: figures, and nothing beside them but units. */
function isValue(s: string): boolean {
  if (!/\d/.test(s) || s.length > 90) return false;
  const words = s.replace(NUMBER, ' ').match(/[a-z]+/gi) ?? [];
  return words.every((w) => UNITS.test(w));
}

/** Names of rules and manuals, whose numbers are not given values. */
const REFS = /\b(?:CAP|CS|FAR|JAR|Part|Annex|Doc|figures?|fig\.?|table|chart|question)[\s-]*[A-Z]{0,4}[\s.-]*\d[\w.()-]*/gi;
const ASKS = /\b(given|calculate|compute|determine|find|estimate|how (?:long|far|much|many|high))\b/i;
/** Points to something to look at, also when no picture came with the question. */
const LOOK =
  /\b(?:CAP\s?69\d|GSPRM|student (?:pilot )?(?:route )?manual|nomogram)\b|\b(?:refer(?:ring|ence)? to|see|use|using|from|in)\s+(?:the\s+)?(?:attached\s+|given\s+|following\s+)?(?:figure|fig\b|appendix|attachment|annex(?!\s*\d{1,2}\b(?!-)))|\battached\b/i;
const DRAWN = /\b(?:graphs?|charts?|diagrams?|tables?|figures?|fig|annex|appendix|attachment|map|plate|curves?|symbols?|METAR|TAF|plan)\b/i;

/** The kind of the question in `getquestion`, for a question of this EASA topic; null when it is neither, or not clear. */
export function questionKind(data: unknown, place: string | undefined): Kind | null {
  const q = isObj(data) && isObj(data.question) ? data.question : null;
  const subject = place?.slice(0, 3);
  if (!q || !subject) return null;
  const fits = (id: Kind) => !!BOOKMARK_CATEGORIES.find((c) => c.id === id)?.subjects?.some((s) => s === subject);
  const detail = isObj(q.detail) ? q.detail : {};
  const raw = typeof detail.title === 'string' ? detail.title : '';
  const title = plain(raw);
  const picture = (Array.isArray(q.imageList) && q.imageList.length > 0) || /<img\b/i.test(raw);
  if (fits('chart') && (LOOK.test(title) || (picture && DRAWN.test(title)))) return 'chart';
  const other = isObj(data) && isObj(data.questionOption) ? data.questionOption : {};
  const options = ['optionA', 'optionB', 'optionC', 'optionD', 'optionE'].map((k) => plain(detail[k]) || plain(other[k])).filter(Boolean);
  if (!fits('calc') || options.length < 3 || !options.every(isValue)) return null;
  const given = title.replace(REFS, ' ').match(NUMBER)?.length ?? 0;
  return given >= 3 || (given >= 2 && ASKS.test(title)) ? 'calc' : null;
}
