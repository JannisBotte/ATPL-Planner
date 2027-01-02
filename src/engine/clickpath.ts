import { SUBJECT, examTime, subtopicById, topicById } from '../domain/syllabus';
import { atplqCountriesOf } from '../domain/defaults';
import type { Settings, Task } from '../domain/types';
import type { PreparedSet } from '../shared/schema';
import { hardest, type Now } from './openQuestions';
import { bookmarkName, bookmarksFor, eveStep, listed, mockStep, placeMarks, readStep, reviewStep, saveStep } from './bookmarks';

const topicLabel = (id: string) => {
  const t = topicById(id);
  return t ? `${t.topic.id} ${t.topic.title}` : id;
};
const subLabel = (id: string) => {
  const s = subtopicById(id);
  return s ? `${s.subtopic.id} ${s.subtopic.title}` : id;
};

/** The second test of a review. When the wrong answers fill the whole set, it is only there in case there are fewer. */
const secondTest = (what: string, questions: number, wrong: number) =>
  questions > wrong
    ? `Test 2 · ${what}, the rest (about ${questions - wrong})`
    : `Test 2 · Only if Test 1 has fewer than ${questions}: ${what[0].toLowerCase()}${what.slice(1)}, the rest`;
const ONLY_IF = /^Test 2 · Only if Test 1 has fewer than \d+: (.)(.*)$/;

/** Said in the reason of a set on the evening before an exam. */
export const LIGHT = 'light touch only, then stop and sleep.';

/** What to do with bookmarks in this set, with the names you use now; empty when there is nothing to say. `now`: the count per question. */
export function markSteps(task: Pick<Task, 'bank' | 'mode' | 'subject' | 'topics' | 'reason'>, settings: Settings, now?: Now): string[] {
  if (task.bank !== 'atplq') return [];
  const review = () => [...readStep(now ? hardest(now, task.subject, task.topics) : null), ...reviewStep(settings, task.subject)];
  switch (task.mode) {
    case 'mock':
    case 'last100':
      return mockStep(settings, task.subject);
    case 'wrong':
      if (task.reason.endsWith(LIGHT)) return eveStep(settings);
      return review();
    case 'review':
    case 'afterLesson':
      return review();
    case 'unseen':
      return saveStep(settings, task.subject);
    default:
      return [];
  }
}

/** Step-by-step instructions for one task in the bank's interface. */
export function stepsFor(task: Omit<Task, 'steps' | 'id'>, settings: Settings, wrongEstimate = 0): string[] {
  const sub = SUBJECT[task.subject];
  const where = task.subtopics?.length
    ? `Subtopic${task.subtopics.length > 1 ? 's' : ''}: ${task.subtopics.map(subLabel).join(', ')}`
    : task.topics.length
      ? `Topic${task.topics.length > 1 ? 's' : ''}: ${task.topics.map(topicLabel).join(', ')}`
      : 'All topics';

  if (task.bank === 'freetas') {
    const base = [`Open FreeTAS › ${sub.short} ${sub.name}`, where];
    if (task.mode === 'wrong') return [...base, 'Only questions you answered wrong', `${task.questions} questions`];
    if (task.mode === 'mock') return [...base, `Exam simulation, ${task.questions} questions`];
    if (task.mode === 'afterLesson' || task.mode === 'review') {
      const w = Math.min(task.questions, wrongEstimate);
      return [
        ...base,
        `Test 1 · Only questions you answered wrong${w ? ` (about ${w})` : ' (maybe none yet)'}`,
        secondTest('New questions', task.questions, w),
      ];
    }
    return [
      ...base,
      `${task.questions} new questions${task.more ? ` (${task.more} more in this pool)` : ''}, read every explanation you got wrong`,
    ];
  }

  const open = `Open ATPLQ › ${sub.short} ${sub.name}`;
  const filters = `Filters: ${[atplqCountriesOf(settings).join(', '), settings.atplqFilter].filter(Boolean).join(' + ')}`;
  const later = bookmarkName(settings, 'later');
  const marks = markSteps(task, settings);
  const placed = (xs: string[]) => placeMarks(xs, marks);
  switch (task.mode) {
    case 'preview':
      return [
        open,
        where,
        filters,
        'Use the mode that shows the correct answer straight away (study or learning mode). If there is none, answer without pressure: this set does not count',
        `Skim ${task.questions} questions: read question, answer and explanation, and note what keeps coming up`,
      ];
    case 'mock':
      return [
        open,
        filters,
        `Exam mode: ${sub.examQuestions} questions in ${sub.examMinutes} min, timed`,
        'Aim for 85 % or more: 75 % passes, the rest is your margin',
        ...marks,
      ];
    case 'last100':
      return [
        open,
        filters,
        'Last real exam questions › last 100',
        `${task.questions} questions in ${examTime(task.subject, task.questions)} min, timed like the exam`,
        'Note every wrong one: they come back tomorrow',
        ...marks,
      ];
    case 'wrong':
      if (task.mix && testParts(task).length > 1) return placed([open, where, filters, ...partSteps(task, settings)]);
      return placed([open, where, filters, 'My progress: Incorrectly answered', `${task.questions} questions`]);
    case 'mixed':
      if (task.timed)
        return [
          open,
          where,
          filters,
          'No filter under My progress (seen and unseen mixed)',
          `${task.questions} questions against the clock: ${examTime(task.subject, task.questions)} min, as in the exam`,
          `Stuck? Best guess, ${later ? `bookmark it as ${later}, ` : ''}move on. Explanations only at the end`,
        ];
      return [open, where, filters, 'No filter under My progress (seen and unseen mixed)', `${task.questions} questions`];
    case 'review':
    case 'afterLesson': {
      if (task.mix) return placed([open, where, filters, ...partSteps(task, settings)]);
      const w = Math.min(task.questions, wrongEstimate);
      return placed([
        open,
        where,
        filters,
        `Test 1 · My progress: Incorrectly answered, all of them${w ? ` (about ${w})` : ' (maybe none yet)'}`,
        secondTest('My progress: Previously unseen questions', task.questions, w),
      ]);
    }
    default:
      return [
        open,
        where,
        filters,
        'My progress: Previously unseen questions',
        `${task.questions} questions, then read the explanation of every wrong one`,
        ...marks,
      ];
  }
}

/** What to pick under My progress in ATPLQ (or the FreeTAS choice), in a few words. */
const PICK: Record<Task['mode'], string> = {
  unseen: 'Unseen',
  afterLesson: 'Incorrect, then unseen',
  review: 'Incorrect, then unseen',
  wrong: 'Incorrectly answered',
  mixed: 'No progress filter',
  mock: 'Exam mode',
  last100: 'Last 100',
  preview: 'Study mode',
};

/** A test of a set: your bookmarks (0), the wrong answers or the only test (1), new questions (2), questions you had before (3). */
export type Part = 0 | 1 | 2 | 3;
type PartsOf = Pick<Task, 'bank' | 'mode' | 'questions' | 'mix'> & { steps?: string[] };

/** From this many questions a test of its own is worth it. */
const DUE_MIN = 5;
const WRONG_MIN = 3;
const REST_MIN = 5;

/** The tests a set is done in, in order, with their questions (see reviewMix.ts for why). */
export function testParts(task: PartsOf): { part: Part; n: number }[] {
  const q = task.questions;
  const review = twoTests(task);
  const { mix } = task;
  if (!mix) return review ? [{ part: 1, n: q }, { part: 2, n: secondTestSize(task) }] : [{ part: 1, n: q }]; // prettier-ignore
  const wrong = review && mix.wrong < WRONG_MIN ? 0 : mix.wrong;
  const half = Math.floor(q / 2);
  let due = 0;
  if (q >= 2 * REST_MIN) {
    if (mix.due == null) due = half;
    else if (mix.due >= DUE_MIN) due = Math.min(mix.due, half, Math.max(DUE_MIN, Math.round((q * mix.due) / (mix.due + wrong))));
  }
  const out: { part: Part; n: number }[] = due ? [{ part: 0, n: due }] : [];
  // bookmarks nobody counted take nothing from the others
  const rest = q - (mix.due == null ? 0 : due);
  if (!review) return [...out, { part: 1, n: rest }];
  const fill = rest - Math.min(wrong, rest);
  if (wrong) out.push({ part: 1, n: fill < REST_MIN ? rest : wrong });
  if (!wrong || fill >= REST_MIN) out.push({ part: mix.left >= Math.max(REST_MIN, fill / 2) ? 2 : 3, n: fill });
  return out;
}

/** The tests without the bookmarks: these make the set done. */
export const ownParts = (task: PartsOf) => testParts(task).filter((x) => x.part);

const PART_STEP: Record<Part, string> = {
  0: 'Bookmarked questions',
  1: 'My progress: Incorrectly answered',
  2: 'My progress: Previously unseen questions',
  3: 'No filter under My progress: the topic has no new questions left',
};
function partSteps(task: PartsOf & Pick<Task, 'subject'>, settings: Settings): string[] {
  const parts = testParts(task);
  return parts.map(({ part, n }, i) => {
    const what = part ? PART_STEP[part] : `Bookmarked questions: only ${listed(bookmarkNames(task, settings) ?? [])}, if there are any`;
    const count = part === 0 && task.mix?.due == null ? '' : ` (${part === 1 || part === 0 ? 'about ' : ''}${n})`;
    return `${parts.length > 1 ? `Test ${i + 1} · ` : ''}${what}${count}`;
  });
}

const PICKS: Record<Part, string> = { 0: 'bookmarks', 1: 'incorrect', 2: 'unseen', 3: 'seen before' };
const picks = (task: PartsOf) => {
  const s = testParts(task)
    .map((x) => PICKS[x.part])
    .join(', then ');
  return s[0].toUpperCase() + s.slice(1);
};

/** The set at a glance, for switching to the bank: subject, topics, what to pick and how many questions. */
export function quickLine(task: Pick<Task, 'subject' | 'topics' | 'subtopics' | 'mode' | 'questions' | 'bank' | 'mix'>): string[] {
  const ids = task.mode === 'mock' || task.mode === 'last100' ? [] : task.subtopics?.length ? task.subtopics : task.topics;
  const pick = task.bank === 'freetas' && task.mode === 'wrong' ? 'Only wrong' : task.mix ? picks(task) : PICK[task.mode];
  return [
    SUBJECT[task.subject].short,
    ...(ids.length ? ids : task.mode === 'mock' || task.mode === 'last100' ? [] : ['all topics']),
    pick,
    `${task.questions} Q`,
  ];
}

/** ATPLQ sets done as two tests: every wrong answer first, then new questions for the rest. */
export const twoTests = (task: Pick<Task, 'bank' | 'mode'>) =>
  task.bank === 'atplq' && (task.mode === 'review' || task.mode === 'afterLesson');

/**
 * New questions in the second test of a review: the rest after the wrong answers. `first`: how many test 1 really had;
 * until that is known, the estimate its step names.
 */
export function secondTestSize(task: Pick<Task, 'questions'> & { steps?: string[] }, first?: number): number {
  if (first != null) return Math.max(1, task.questions - first);
  if (task.steps?.some((s) => ONLY_IF.test(s))) return 1;
  const m = task.steps?.map((s) => /^Test 2 · .*about (\d+)/.exec(s)).find(Boolean);
  return Math.max(1, Math.min(task.questions, m ? +m[1] : task.questions));
}

/** The steps of a set with its first test done: how many questions were answered, and so how many are left for the last test. */
export function stepsAfter(task: PartsOf & { steps: string[] }, steps: string[], first: number): string[] {
  const last = `Test ${testParts(task).length} · `;
  const left = Math.max(1, task.questions - first);
  if (task.mix) return steps.map((s) => (s.startsWith(last) ? s.replace(/\((about )?\d+\)$/, `(${left})`) : s));
  return steps.map((s) =>
    s.startsWith('Test 1 · ')
      ? s.replace(/ \((about \d+|maybe none yet)\)$/, ` (done: ${first})`)
      : s.startsWith('Test 2 · ')
        ? s
            .replace(ONLY_IF, (_, a: string, rest: string) => `Test 2 · ${a.toUpperCase()}${rest} (about 0)`)
            .replace(/\(about \d+\)$/, `(${left})`)
        : s,
  );
}

/**
 * The bookmark categories for the first test of a review; null where there are none to repeat. When Review later is filled
 * for you, it holds all that is due; else Calculation and Chart come along where they fit.
 */
export function bookmarkNames(task: Pick<Task, 'bank' | 'mode' | 'subject'> & { reason?: string }, settings: Settings): string[] | null {
  if (task.bank !== 'atplq' || !['review', 'afterLesson', 'wrong'].includes(task.mode) || task.reason?.endsWith(LIGHT)) return null;
  const names = bookmarksFor(settings, task.subject, settings.autoBookmark ? ['later'] : ['later', 'calc', 'chart']).map((b) => b.name);
  return names.length ? names : null;
}

/**
 * What the extension needs to fill in ATPLQ's New Test form for one test of this set (the first one when not said).
 * `first`: questions of the set answered so far, so the last test gets the rest. The bookmarks can be asked for
 * also when they are not planned.
 */
export function preparedSet(
  task: Omit<Task, 'id' | 'steps'> & { steps?: string[] },
  settings: Settings,
  at: number,
  part?: Part,
  first?: number,
): PreparedSet {
  const sub = SUBJECT[task.subject];
  const whole = task.mode === 'mock' || task.mode === 'last100';
  const parts = testParts(task);
  const i = Math.max(0, part == null ? 0 : parts.findIndex((x) => x.part === part));
  const now = part === 0 ? 0 : parts[i].part;
  const marks = now === 0 ? bookmarkNames(task, settings) : null;
  const review = twoTests(task);
  const last = i === parts.length - 1;
  const left = Math.max(1, task.questions - (first ?? 0));
  const progress = marks
    ? 'Bookmarked questions'
    : task.mode === 'unseen' || now === 2
      ? 'Previously unseen'
      : task.mode === 'wrong' || (review && now === 1)
        ? 'Incorrectly answered'
        : task.mode === 'last100'
          ? 'Last Real Exam Questions'
          : '';
  const ids = whole ? [] : task.subtopics?.length ? task.subtopics : task.topics;
  const planned = parts.find((x) => x.part === now)?.n;
  const questions = marks
    ? (planned ?? Math.max(5, Math.round(task.questions / 2)))
    : whole
      ? 0
      : review && now === 1
        ? // all of them, unless there are more than the set has room for
          task.mix && task.mix.wrong > planned!
          ? planned!
          : 0
        : (review || parts.length > 1) && last && first != null
          ? left
          : planned!;
  const countries = atplqCountriesOf(settings);
  const what = marks
    ? 'bookmarks'
    : now === 2
      ? `${questions} new questions`
      : now === 3
        ? `${questions} you had before`
        : questions
          ? `${questions} ${review ? 'wrong answers' : 'questions'}`
          : review
            ? 'every wrong answer'
            : task.mode === 'mock'
              ? 'exam'
              : 'all questions';
  const number = parts.length > 1 && parts[i].part === now ? `test ${i + 1} of ${parts.length}: ` : '';
  return {
    bank: 'atplq',
    subject: task.subject,
    topics: whole ? [] : task.topics,
    ...(!whole && task.subtopics?.length ? { subtopics: task.subtopics } : {}),
    questions,
    progress,
    ...(marks ? { bookmarks: marks } : {}),
    realExam: !marks && /real exam/i.test(settings.atplqFilter),
    ...(countries.length && !marks ? { countries } : {}),
    kind: task.mode === 'mock' ? 'exam' : 'study',
    label: `${sub.short} ${ids.length ? ids.join(', ') : 'all topics'} · ${number}${what}`,
    at,
  };
}
