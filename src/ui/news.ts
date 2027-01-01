/**
 * What's new: a small window, once per device, after a change people should know about. Every such change adds an entry
 * at the end of NEWS: what is new in a sentence or two, and what they have to do or set differently, or that there is
 * nothing to do. Small fixes and polish stay out of it.
 */
import { create } from 'zustand';
import type { IconName } from './components/Icon';

export interface News {
  /** Counts up by one; the device remembers the last one it showed. */
  n: number;
  icon: IconName;
  title: string;
  /** What is new or different. */
  what: string;
  /** What to do or to set, one step each. Empty: nothing changes for you. */
  todo: string[];
  /** Where that is done. */
  link?: { to: string; label: string };
}

export const NEWS: News[] = [
  {
    n: 1,
    icon: 'check',
    title: 'Bookmark only what you guessed',
    what: 'Wrong questions come back by themselves until you got them right on two days. What the planner cannot see is a lucky guess.',
    todo: [
      'Right, but guessed? Bookmark the question in ATPLQ as Review later. Nothing else.',
      'Once: create a bookmark category called Last look in ATPLQ, then let the planner set the bookmarks for you.',
    ],
    link: { to: '/settings#set-bookmarks', label: 'Open bookmarks' },
  },
  {
    n: 2,
    icon: 'link',
    title: 'Two devices, or the Home Screen',
    what: 'Planner on one device, ATPLQ on another: tests are filled in there and results come back. They reach the planner on your Home Screen, too.',
    todo: [
      'Once: sign in and switch on Second screen.',
      'On every iPad or iPhone where you use ATPLQ: open the planner once in Safari, signed in to the same account.',
    ],
    link: { to: '/settings#set-together', label: 'Open Second screen' },
  },
  {
    n: 3,
    icon: 'globe',
    title: 'A new Earth in your Logbook',
    what: 'The globe is a real satellite picture now, with mountains and sea floor, and stays sharp when you zoom in.',
    todo: [],
    link: { to: '/logbook', label: 'See it' },
  },
  {
    n: 4,
    icon: 'check',
    title: 'Bookmarks set for you, now in time',
    what: 'ATPLQ goes on at once after a right answer. So the bookmark is set before you answer, and taken back if you are wrong.',
    todo: [
      'Update the extension, or the script in Safari, to 0.9.14 on every device.',
      'Guessing? Save the question in Review later before you tap your answer.',
    ],
    link: { to: '/settings#set-ios', label: 'iPad and iPhone' },
  },
  {
    n: 5,
    icon: 'check',
    title: 'Prepare fills in your bookmarks',
    what: 'Bookmarks are a test of a review set, and Prepare sets the filter for them in ATPLQ. Wrong calculations and charts can be bookmarked for you.',
    todo: [
      'Update the extension, or the script in Safari, to 0.9.16 on every device.',
      'For calculations and charts: create both categories in ATPLQ and tick Sort wrong answers in Settings.',
      'No bookmarks in a topic? Skip test 1, the set still counts as done.',
    ],
    link: { to: '/settings#set-bookmarks', label: 'Settings' },
  },
  {
    n: 6,
    icon: 'check',
    title: 'Each review gets the tests it needs',
    what: 'Bookmarks, wrong answers and new questions are planned by your numbers: what is due comes, what is not worth a test is left out.',
    todo: ['Nothing to change. Why today on a set says what was found.'],
    link: { to: '/guide#bookmarks', label: 'How it works' },
  },
];

/** More than this at once nobody reads: after a long break only the newest. */
const MOST = 3;
const KEY = 'atplPlanner.news';

/** What to show at start: nothing to someone new (to them everything is), else what came since the last time. */
export function unread(news: News[], seen: number | null, isNew: boolean): News[] {
  if (seen == null && isNew) return [];
  return news.filter((x) => x.n > (seen ?? 0)).slice(-MOST);
}

const seenHere = () => {
  const v = parseInt(localStorage.getItem(KEY) ?? '', 10);
  return Number.isFinite(v) ? v : null;
};
export const markNews = (n: number) => localStorage.setItem(KEY, String(Math.max(n, seenHere() ?? 0)));

export const useNews = create<{ list: News[] }>(() => ({ list: [] }));
/** At start, once the plan of this device is loaded. */
export function startNews(isNew: boolean) {
  const list = unread(NEWS, seenHere(), isNew);
  if (list.length) useNews.setState({ list });
  else markNews(NEWS[NEWS.length - 1].n);
}
/** Again, from the menu or the foot of the page. */
export const openNews = () => useNews.setState({ list: NEWS.slice(-MOST) });
