import type { IconName } from './components/Icon';

export type PageGroup = 'Plan' | 'Results' | 'Dates' | 'Setup';

export interface PageInfo {
  to: string;
  label: string;
  icon: IconName;
  group: PageGroup;
  /** One line: what the page is for. */
  what: string;
  /** In the short bar on tablets and the tab bar on phones. */
  main?: boolean;
  /** Only under More, not in the app bar. */
  menuOnly?: boolean;
}

/** Every page, in menu order: one place for names, icons and what each is for. */
export const PAGES: PageInfo[] = [
  { to: '/', label: 'Today', icon: 'today', group: 'Plan', what: 'What to practise today, set by set, and ticking it off', main: true },
  {
    to: '/calendar',
    label: 'Calendar',
    icon: 'calendar',
    group: 'Plan',
    what: 'The plan for the coming weeks, lessons and exams',
    main: true,
  },
  {
    to: '/subjects',
    label: 'Progress',
    icon: 'progress',
    group: 'Results',
    what: 'Coverage and scores per subject, weak topics, coming reviews',
    main: true,
  },
  {
    to: '/history',
    label: 'History',
    icon: 'history',
    group: 'Results',
    what: 'Every result with time and score; add or correct one',
    main: true,
  },
  {
    to: '/timetable',
    label: 'Timetable',
    icon: 'timetable',
    group: 'Dates',
    what: 'School lessons: import your calendar and check the topics',
    main: true,
  },
  { to: '/exams', label: 'Exams', icon: 'exams', group: 'Dates', what: 'Progress tests and LBA exam days' },
  { to: '/settings', label: 'Settings', icon: 'settings', group: 'Setup', what: 'Study time, reviews, ATPLQ filters, sync and backup' },
  {
    to: '/counts',
    label: 'Question counts',
    icon: 'counts',
    group: 'Setup',
    what: 'How many questions each subject, topic and subtopic has in ATPLQ and FreeTAS',
    menuOnly: true,
  },
  { to: '/guide', label: 'Guide', icon: 'guide', group: 'Setup', what: 'How the planner works, step by step' },
];

export const GROUPS: { id: PageGroup; title: string }[] = [
  { id: 'Plan', title: 'Plan' },
  { id: 'Results', title: 'Results' },
  { id: 'Dates', title: 'Lessons and exams' },
  { id: 'Setup', title: 'Setup and help' },
];

export const pageOf = (to: string) => PAGES.find((p) => p.to === to);
