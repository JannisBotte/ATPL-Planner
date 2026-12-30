/**
 * How well each question sits, counted from the answers ATPLQ saves: a question answered wrong is safe again once it was
 * right on two different days (three when it was wrong three times or more). A wrong answer puts it back to the start.
 * ATPLQ's own "Incorrectly answered" lets a question go after one right answer; this says which of those need another look.
 *
 * Only questions that were wrong at least once are kept, with their id, the days and right or wrong: no text, no names.
 * Pure: the glue is in studyWatch.ts.
 */

/** One answer: the day (YYYY-MM-DD, local), right (1) or wrong (0), the test's id. */
export type Mark = [day: string, right: 0 | 1, test: string];
/** Question id → its answers, oldest first. */
export type Ladder = Record<string, Mark[]>;

const KEEP_ANSWERS = 10;
const KEEP_QUESTIONS = 6000;

/** Adds a test's answers. A test counts once per question: what is read again later only corrects it. */
export function addToLadder(ladder: Ladder, test: string, day: string, answers: Record<string, boolean>): Ladder {
  const out = { ...ladder };
  for (const [qid, right] of Object.entries(answers)) {
    const old = out[qid] ?? [];
    // read again: the day it was first counted stays
    const was = old.find((m) => m[2] === test);
    const next = [...old.filter((m) => m !== was), [was?.[0] ?? day, right ? 1 : 0, test] as Mark].sort((a, b) =>
      a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0,
    );
    if (next.some((m) => !m[1])) out[qid] = next.slice(-KEEP_ANSWERS);
    else delete out[qid];
  }
  const ids = Object.keys(out);
  if (ids.length <= KEEP_QUESTIONS) return out;
  // the safe ones not seen for longest go first
  const order = ids.sort(
    (a, b) =>
      Number(standing(out[b]).stage === 'safe') - Number(standing(out[a]).stage === 'safe') ||
      (out[a].at(-1)![0] < out[b].at(-1)![0] ? -1 : 1),
  );
  for (const id of order.slice(0, ids.length - KEEP_QUESTIONS)) delete out[id];
  return out;
}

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

export interface Advice {
  tone: 'save' | 'keep' | 'safe' | 'hard';
  title: string;
  text: string;
}

const nth = (n: number) =>
  `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

/** What to do with a question just answered; null when there is nothing to do. `saved`: it has a bookmark. */
export function adviceFor(marks: Mark[] | undefined, saved: boolean): Advice | null {
  if (!marks?.length) return null;
  const { stage, wrongs, days, need } = standing(marks);
  if (stage === 'wrong')
    return wrongs >= 3
      ? {
          tone: 'hard',
          title: `Wrong for the ${nth(wrongs)} time`,
          text: 'Note why, and save it in Last look for the day before the exam.',
        }
      : null;
  if (stage === 'safe')
    return saved
      ? { tone: 'safe', title: `Safe: right on ${days} days`, text: 'Take it out of Review later.' }
      : days === need
        ? { tone: 'safe', title: `Safe: right on ${days} days`, text: 'Nothing left to do.' }
        : null;
  return saved
    ? { tone: 'keep', title: `Right on ${days} of ${need} days`, text: 'Leave it in Review later: once more on another day.' }
    : { tone: 'save', title: `Right on ${days} of ${need} days`, text: 'Save it in Review later: once more on another day.' };
}

/** How many questions are where, for the extension's window. */
export function ladderCounts(ladder: Ladder): Record<Standing['stage'], number> {
  const n = { wrong: 0, once: 0, safe: 0 };
  for (const m of Object.values(ladder)) n[standing(m).stage]++;
  return n;
}
