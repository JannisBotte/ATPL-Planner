import { SUBJECT, examTime, subtopicById, topicById } from '../domain/syllabus';
import { atplqCountriesOf } from '../domain/defaults';
import type { Settings, Task } from '../domain/types';
import type { PreparedSet } from '../shared/schema';
import { hardest, type Now } from './openQuestions';
import { bookmarkName, bookmarksFor, eveStep, isMarkTest, mockStep, placeMarks, readStep, reviewStep, saveStep } from './bookmarks';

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
  const review = () => {
    const waiting = now && settings.autoBookmark ? task.topics.reduce((a, t) => a + (now.once[t] ?? 0), 0) : 0;
    return [
      ...readStep(now ? hardest(now, task.subject, task.topics) : null),
      ...reviewStep(settings, task.subject, task.topics.length, waiting),
    ];
  };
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

/** The set at a glance, for switching to the bank: subject, topics, what to pick and how many questions. */
export function quickLine(task: Pick<Task, 'subject' | 'topics' | 'subtopics' | 'mode' | 'questions' | 'bank'>): string[] {
  const ids = task.mode === 'mock' || task.mode === 'last100' ? [] : task.subtopics?.length ? task.subtopics : task.topics;
  const pick = task.bank === 'freetas' && task.mode === 'wrong' ? 'Only wrong' : PICK[task.mode];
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

/** The steps of a two-test set once test 1 is done: how many it had, and so how many are left for test 2. */
export const stepsAfter = (steps: string[], questions: number, first: number) =>
  steps.map((s) =>
    s.startsWith('Test 1 · ')
      ? s.replace(/ \((about \d+|maybe none yet)\)$/, ` (done: ${first})`)
      : s.startsWith('Test 2 · ')
        ? s
            .replace(ONLY_IF, (_, a: string, rest: string) => `Test 2 · ${a.toUpperCase()}${rest} (about 0)`)
            .replace(/\(about \d+\)$/, `(${Math.max(1, questions - first)})`)
        : s,
  );

/** The bookmarks a review starts with, as a test of their own; null where there are none to repeat. */
export function bookmarkNames(task: Pick<Task, 'bank' | 'mode' | 'subject' | 'reason'>, settings: Settings): string[] | null {
  if (task.bank !== 'atplq' || !['review', 'afterLesson', 'wrong'].includes(task.mode) || task.reason.endsWith(LIGHT)) return null;
  const names = bookmarksFor(settings, task.subject, ['later', 'calc', 'chart']).map((b) => b.name);
  return names.length ? names : null;
}

/** A step of a set that starts with its bookmarks, counted with them: they are test 1, the wrong answers test 2, the new questions test 3. */
export const countMarkTest = (step: string) =>
  isMarkTest(step)
    ? step.replace(/^First/, 'Test 1')
    : step.replace(/\bTest ([12])\b/g, (_, n: string) => `Test ${+n + 1}`).replace(/\(done: (\d+)\)$/, '(done, $1 questions so far)');

/**
 * What the extension needs to fill in ATPLQ's New Test form for this set. A review is two tests:
 * part 1 every wrong answer, part 2 new questions for the rest; part 0 your bookmarks in its topics, before either.
 */
export function preparedSet(
  task: Omit<Task, 'id' | 'steps'> & { steps?: string[] },
  settings: Settings,
  at: number,
  part: 0 | 1 | 2 = 1,
  first?: number,
): PreparedSet {
  const sub = SUBJECT[task.subject];
  const whole = task.mode === 'mock' || task.mode === 'last100';
  const marks = part === 0 ? bookmarkNames(task, settings) : null;
  const second = part === 2 && twoTests(task);
  const firstWrong = !marks && !second && twoTests(task);
  const progress = marks
    ? 'Bookmarked questions'
    : task.mode === 'unseen' || second
      ? 'Previously unseen'
      : task.mode === 'wrong' || firstWrong
        ? 'Incorrectly answered'
        : task.mode === 'last100'
          ? 'Last Real Exam Questions'
          : '';
  const ids = whole ? [] : task.subtopics?.length ? task.subtopics : task.topics;
  // the bookmarks count towards the set: at most half of it, so wrong answers and new questions keep their place
  const questions = marks
    ? Math.max(5, Math.round(task.questions / 2))
    : whole || firstWrong
      ? 0
      : second
        ? secondTestSize(task, first)
        : task.questions;
  const countries = atplqCountriesOf(settings);
  const before = bookmarkNames(task, settings) ? 1 : 0;
  const of = before + (twoTests(task) ? 2 : 1);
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
    label: `${sub.short} ${ids.length ? ids.join(', ') : 'all topics'} · ${
      marks
        ? `test 1 of ${of}: bookmarks`
        : firstWrong
          ? `test ${before + 1} of ${of}: every wrong answer`
          : second
            ? `test ${of} of ${of}: ${questions} new questions`
            : questions
              ? `${questions} questions`
              : task.mode === 'mock'
                ? 'exam'
                : 'all questions'
    }`,
    at,
  };
}
