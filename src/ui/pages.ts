import type { IconName } from './components/Icon';

/** Daily use (the bar and tab bar) or setup (behind the Setup tab). */
export type PageGroup = 'Daily' | 'Setup' | 'Help';

export interface PageInfo {
  to: string;
  label: string;
  icon: IconName;
  group: PageGroup;
  /** One line: what the page is for. */
  what: string;
}

/** Every page, in menu order: one place for names, icons and what each is for. */
export const PAGES: PageInfo[] = [
  { to: '/', label: 'Today', icon: 'today', group: 'Daily', what: 'What to practise today, set by set, and ticking it off' },
  {
    to: '/calendar',
    label: 'Calendar',
    icon: 'calendar',
    group: 'Daily',
    what: 'The plan for the coming weeks, lessons and exams',
  },
  {
    to: '/subjects',
    label: 'Progress',
    icon: 'progress',
    group: 'Daily',
    what: 'Coverage and scores per subject, weak topics, coming reviews',
  },
  {
    to: '/history',
    label: 'History',
    icon: 'history',
    group: 'Daily',
    what: 'Every result with time and score; add or correct one',
  },
  {
    to: '/timetable',
    label: 'Timetable',
    icon: 'timetable',
    group: 'Setup',
    what: 'School lessons: import your calendar and check the topics',
  },
  { to: '/exams', label: 'Exams', icon: 'exams', group: 'Setup', what: 'Progress tests and LBA exam days' },
  { to: '/settings', label: 'Settings', icon: 'settings', group: 'Setup', what: 'Study time, reviews, ATPLQ filters, sync and backup' },
  {
    to: '/counts',
    label: 'Question counts',
    icon: 'counts',
    group: 'Setup',
    what: 'How many questions each subject, topic and subtopic has in ATPLQ and FreeTAS',
  },
  { to: '/guide', label: 'Guide', icon: 'guide', group: 'Help', what: 'How the planner works, step by step' },
];

export const GROUPS: { id: PageGroup; title: string }[] = [
  { id: 'Daily', title: 'Daily use' },
  { id: 'Setup', title: 'Setup' },
  { id: 'Help', title: 'Help' },
];

/** The pages of daily use: the app bar and the tab bar. */
export const DAILY = () => PAGES.filter((p) => p.group === 'Daily');
/** Setup pages (and help), behind the Setup tab. */
export const isSetupPage = (path: string) =>
  path === '/setup' || PAGES.some((p) => p.group !== 'Daily' && path.startsWith(p.to) && p.to !== '/');

export const pageOf = (to: string) => PAGES.find((p) => p.to === to);
