/**
 * How well each question sits, counted from the answers ATPLQ saves: a question answered wrong is safe again once it was
 * right on two different days (three when it was wrong three times or more). A wrong answer puts it back to the start.
 * ATPLQ's own "Incorrectly answered" lets a question go after one right answer; this says which of those need another look.
 *
 * Only questions that were wrong at least once are kept, with their id, subtopic, the days and right or wrong: no text, no
 * names. Counted by the extension, kept in the account by the planner, so every device knows the same. Pure.
 */

/** One answer: the day (YYYY-MM-DD, local), right (1) or wrong (0), the test's id. */
export type Mark = [day: string, right: 0 | 1, test: string];
/** Question id → its subtopic or topic (EASA id, may be empty) and its answers, oldest first, as short text (see `marksText`). */
export type Ladder = Record<string, string>;

const KEEP_ANSWERS = 8;
const KEEP_QUESTIONS = 6000;
const DAY = 86_400_000;
const START = Date.UTC(2026, 0, 1);

/** "022-02-04|a3-k2f,a5+k9x": the day since 2026 and the test's number, both to base 36, + right, - wrong. */
export const marksText = (place: string, marks: Mark[]) =>
  `${place}|${marks.map(([d, r, t]) => `${Math.max(0, Math.round((Date.parse(d) - START) / DAY)).toString(36)}${r ? '+' : '-'}${(+t).toString(36)}`).join()}`;

export function marksOf(v: string | undefined): Mark[] {
  return [...(v ?? '').matchAll(/([0-9a-z]+)([+-])([0-9a-z]+)/g)]
    .filter((m) => m.index > (v ?? '').indexOf('|'))
    .map((m) => [new Date(START + parseInt(m[1], 36) * DAY).toISOString().slice(0, 10), m[2] === '+' ? 1 : 0, String(parseInt(m[3], 36))]);
}
export const placeOf = (v: string | undefined) => (v ?? '').split('|')[0];

/** What another page or device sent: only entries in the right form. */
export function readLadder(v: unknown): Ladder {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  return Object.fromEntries(
    Object.entries(v)
      .filter(
        ([k, x]) =>
          /^\d{1,12}$/.test(k) && typeof x === 'string' && /^[\d-]{0,9}\|[0-9a-z]+[+-][0-9a-z]+(,[0-9a-z]+[+-][0-9a-z]+){0,15}$/.test(x),
      )
      .slice(0, KEEP_QUESTIONS * 2),
  );
}

const byDay = (a: Mark, b: Mark) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : +a[2] - +b[2]);
const put = (out: Ladder, id: string, place: string, marks: Mark[]) => {
  if (marks.some((m) => !m[1])) out[id] = marksText(place, marks.sort(byDay).slice(-KEEP_ANSWERS));
  else delete out[id];
};

/** The safe ones not seen for longest go first when there are too many. */
function trim(out: Ladder): Ladder {
  const ids = Object.keys(out);
  if (ids.length <= KEEP_QUESTIONS) return out;
  const rank = ids.map((id) => {
    const m = marksOf(out[id]);
    return { id, safe: standing(m).stage === 'safe' ? 0 : 1, day: m.at(-1)![0] };
  });
  rank.sort((a, b) => a.safe - b.safe || (a.day < b.day ? -1 : a.day > b.day ? 1 : +a.id - +b.id));
  for (const { id } of rank.slice(0, ids.length - KEEP_QUESTIONS)) delete out[id];
  return out;
}

/** Adds a test's answers. A test counts once per question: what is read again later only corrects it. */
export function addToLadder(
  ladder: Ladder,
  test: string,
  day: string,
  answers: Record<string, boolean>,
  places: Record<string, string | undefined> = {},
): Ladder {
  const out = { ...ladder };
  for (const [qid, right] of Object.entries(answers)) {
    const old = marksOf(out[qid]);
    // read again: the day it was first counted stays
    const was = old.find((m) => m[2] === test);
    put(out, qid, places[qid] || placeOf(out[qid]), [...old.filter((m) => m !== was), [was?.[0] ?? day, right ? 1 : 0, test]]);
  }
  return trim(out);
}

/**
 * Questions of a test made of "Incorrectly answered": each was wrong before, also those from the time before the count
 * began. They get one wrong answer of an unknown day (the first there is, test 0), the same on every device.
 */
export function knownWrong(ladder: Ladder, ids: string[], places: Record<string, string | undefined> = {}): Ladder {
  const missing = ids.filter((id) => !ladder[id]);
  if (!missing.length) return ladder;
  return addToLadder(ladder, '0', new Date(START).toISOString().slice(0, 10), Object.fromEntries(missing.map((id) => [id, false])), places);
}

/** Two devices' counts together: every test once per question. The order does not matter. */
export function mergeLadders(a: Ladder, b: Ladder): Ladder {
  const out = { ...a };
  for (const [id, v] of Object.entries(b)) {
    if (!out[id] || out[id] === v) {
      out[id] = v;
      continue;
    }
    const tests = new Map<string, Mark>();
    for (const m of [...marksOf(out[id]), ...marksOf(v)]) {
      const o = tests.get(m[2]);
      tests.set(m[2], o ? [o[0] < m[0] ? o[0] : m[0], o[1] && m[1] ? 1 : 0, m[2]] : m);
    }
    const [x, y] = [placeOf(out[id]), placeOf(v)];
    put(out, id, x.length > y.length || (x.length === y.length && x > y) ? x : y, [...tests.values()]);
  }
  return trim(out);
}

export const sameLadder = (a: Ladder, b: Ladder) => {
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every((id) => a[id] === b[id]);
};

export interface Standing {
  stage: 'wrong' | 'once' | 'safe';
  /** Tests in which it was wrong. */
  wrongs: number;
  /** Different days it was right since it was last wrong, and how many it takes. */
  days: number;
  need: number;
}

export function standing(marks: Mark[]): Standing {
  const wrongs = marks.filter((m) => !m[1]).length;
  const need = wrongs >= 3 ? 3 : 2;
  const last = marks.map((m) => m[1]).lastIndexOf(0);
  const days = new Set(marks.slice(last + 1).map((m) => m[0])).size;
  return { stage: !days ? 'wrong' : days >= need ? 'safe' : 'once', wrongs, days, need };
}

/** What to do in ATPLQ: put the question into a bookmark category (on) or take it out. */
export interface MarkOp {
  name: string;
  on: boolean;
}

export interface Advice {
  tone: 'save' | 'keep' | 'safe' | 'hard';
  title: string;
  /** What to do yourself. */
  text: string;
  /** The same as bookmarks to set or take off, and what to say once that is done. */
  ops: MarkOp[];
  done: string;
}

/** Your names for the two categories this uses (engine/bookmarks.ts); null for one you do not use. */
export interface MarkNames {
  later: string | null;
  last: string | null;
}
/** Your names for the categories wrong calculations and charts go into, when you want that (Settings.autoSort). */
export interface SortNames {
  calc: string | null;
  chart: string | null;
}
export const MARK_NAMES: MarkNames = { later: 'Review later', last: 'Last look' };

const nth = (n: number) => {
  const e = n % 100 > 10 && n % 100 < 14 ? 0 : n % 10;
  return `${n}${['th', 'st', 'nd', 'rd'][e] ?? 'th'}`;
};

/** What to do with a question just answered; null when there is nothing to do. `saved`: it has a bookmark. */
export function adviceFor(marks: Mark[], saved: boolean, names: MarkNames = MARK_NAMES): Advice | null {
  if (!marks.some((m) => !m[1])) return null;
  const { stage, wrongs, days, need } = standing(marks);
  const { later, last } = names;
  if (stage === 'wrong') {
    if (wrongs < 3) return null;
    const title = `Wrong for the ${nth(wrongs)} time`;
    if (!last) return { tone: 'hard', title, text: 'Note why.', ops: [], done: '' };
    return {
      tone: 'hard',
      title,
      text: `Note why, and save it in ${last} for the day before the exam.`,
      ops: [{ name: last, on: true }],
      done: `Saved in ${last}. Note why.`,
    };
  }
  if (stage === 'safe') {
    const off = [later, last].filter((x): x is string => !!x);
    if (!saved && days !== need) return null;
    return {
      tone: 'safe',
      title: `Safe: right on ${days} days`,
      text: saved && off.length ? `Take it out of ${off.join(' and ')}.` : 'Nothing left to do.',
      ops: saved ? off.map((name) => ({ name, on: false })) : [],
      done: `No longer in ${off.join(' or ')}.`,
    };
  }
  if (!later) return null;
  const title = `Right on ${days} of ${need} days`;
  return saved
    ? { tone: 'keep', title, text: 'Leave the bookmark: once more on another day.', ops: [], done: '' }
    : {
        tone: 'save',
        title,
        text: `Save it in ${later}: once more on another day.`,
        ops: [{ name: later, on: true }],
        done: `Saved in ${later}: once more on another day.`,
      };
}

/** How many questions are where. */
export function ladderCounts(ladder: Ladder): Record<Standing['stage'], number> {
  const n = { wrong: 0, once: 0, safe: 0 };
  for (const v of Object.values(ladder)) n[standing(marksOf(v)).stage]++;
  return n;
}
