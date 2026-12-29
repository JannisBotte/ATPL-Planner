/**
 * The bookmark categories the planner uses in ATPLQ. Each stands for one reason a question is worth another look, belongs
 * to the subjects where that happens, and has a fixed moment to come back. "Review later" comes with ATPLQ; the others you
 * create there once, under these names or your own. Pure.
 */
import type { Settings, SubjectCode } from '../domain/types';

export type BookmarkId = 'later' | 'calc' | 'chart' | 'heart' | 'trap' | 'ask' | 'last';

export interface BookmarkCategory {
  id: BookmarkId;
  /** The name in ATPLQ, unless you chose your own. */
  name: string;
  /** Set it when. */
  set: string;
  /** The moment the planner sends you back to it. */
  again: string;
  /** Said in a set's steps, right behind the name. */
  short: string;
  /** Only in these subjects; missing: in all. */
  subjects?: SubjectCode[];
  /** Comes with ATPLQ. */
  given?: true;
}

export const BOOKMARK_CATEGORIES: BookmarkCategory[] = [
  {
    id: 'later',
    name: 'Review later',
    set: 'You guessed, or do not understand it yet, even if the answer was right.',
    again: 'At the end of the next review of the topic',
    short: 'guessed',
    given: true,
  },
  {
    id: 'calc',
    name: 'Calculation',
    set: 'The way to the answer took too long, or you lost it halfway.',
    again: 'In reviews: do two or three again on paper',
    short: 'too slow',
    subjects: ['031', '032', '033', '061'],
  },
  {
    id: 'chart',
    name: 'Chart',
    set: 'You misread a graph, table, map or weather chart, or did not know where to start.',
    again: 'In reviews: do two or three again with the chart in hand',
    short: 'misread',
    subjects: ['031', '032', '033', '050', '061'],
  },
  {
    id: 'heart',
    name: 'By heart',
    set: 'A limit, number, definition or formula you simply have to know.',
    again: 'After every mock and last-100 set',
    short: 'numbers, limits, definitions',
    subjects: ['010', '021', '022', '040', '050', '062', '070', '081', '090'],
  },
  {
    id: 'trap',
    name: 'Trap',
    set: 'You know the topic, but the wording got you: NOT, EXCEPT, two answers almost the same.',
    again: 'After every mock and last-100 set',
    short: 'tricky wording',
  },
  {
    id: 'ask',
    name: 'Ask',
    set: 'The explanation does not help: something for your instructor.',
    again: 'The evening before the next lesson of the subject',
    short: 'for your instructor',
  },
  {
    id: 'last',
    name: 'Last look',
    set: 'What still will not stick after a mock. At most 20 per subject.',
    again: 'The day before the exam, from your exam sheet',
    short: 'still will not stick',
  },
];

/** Where ATPLQ keeps them. */
export const SAVED = 'Saved Tests › Question Bookmarks';

const CATEGORY = Object.fromEntries(BOOKMARK_CATEGORIES.map((c) => [c.id, c])) as Record<BookmarkId, BookmarkCategory>;

/** The name a category has in your ATPLQ; null when you do not use it. */
export function bookmarkName(settings: Pick<Settings, 'bookmarks'>, id: BookmarkId): string | null {
  const own = settings.bookmarks?.[id];
  if (own === false) return null;
  return own?.trim() || CATEGORY[id].name;
}

/** The names to use in a subject, of these categories, in this order: those you use and that fit the subject. */
export function bookmarksFor(settings: Pick<Settings, 'bookmarks'>, subject: SubjectCode, ids: BookmarkId[]) {
  return ids.flatMap((id) => {
    const name = bookmarkName(settings, id);
    const c = CATEGORY[id];
    return name && (!c.subjects || c.subjects.includes(subject)) ? [{ id, name, short: c.short }] : [];
  });
}

/** "A", "A and B", "A, B and C". */
export const listed = (xs: string[]) => xs.join(', ').replace(/, ([^,]*)$/, ' and $1');

const names = (settings: Settings, subject: SubjectCode, ids: BookmarkId[]) => bookmarksFor(settings, subject, ids).map((b) => b.name);

/** The step of a set of new questions: what to save, as it comes up. At most four, those of the subject. */
export function saveStep(settings: Settings, subject: SubjectCode): string[] {
  const xs = bookmarksFor(settings, subject, ['later', 'calc', 'chart', 'heart', 'trap']);
  return xs.length ? [`Bookmark as you go: ${xs.map((b) => `${b.name} (${b.short})`).join(' · ')}`] : [];
}

/** The step at the end of a review: the guesses of its topics, and two or three to do again in subjects with calculations or charts. */
export function reviewStep(settings: Settings, subject: SubjectCode, topics: number): string[] {
  const later = names(settings, subject, ['later']);
  const again = names(settings, subject, ['calc', 'chart']);
  if (!later.length && !again.length) return [];
  const parts = [...later, ...(again.length ? [`two or three from ${listed(again)}`] : [])];
  const where = topics > 1 ? 'these topics' : topics ? 'this topic' : 'this subject';
  return [`Then · ${SAVED}: ${parts.join(', then ')}, in ${where} (if any). Sure now? Take it off`];
}

/** The step on the evening before an exam: only what you kept for it. */
export function eveStep(settings: Settings): string[] {
  const last = bookmarkName(settings, 'last');
  return last ? [`Then · ${SAVED}: read ${last} in this subject (if any), nothing else`] : [];
}

/** A step about bookmarks, or about the flags from before them: saved plans keep their steps as they were written. */
export const isMarkStep = (s: string) => /^(Flag|Bookmark) as you go|Question Bookmarks:|My markings:/.test(s);

/** The step after a mock or last-100 set. */
export function mockStep(settings: Settings, subject: SubjectCode): string[] {
  const read = names(settings, subject, ['heart', 'trap']);
  const last = bookmarkName(settings, 'last');
  if (!read.length && !last) return [];
  const keep = last ? `what still will not stick goes into ${last}` : '';
  return [`Afterwards · ${SAVED}: ${read.length ? `read ${listed(read)} in this subject${keep && `; ${keep}`}` : keep}`];
}
