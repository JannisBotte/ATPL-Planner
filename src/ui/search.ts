/** What the search in the app bar can find: pages, parts of pages and guide sections. No React here, so it can be tested. */

export interface Place {
  /** What you are looking for, as the result shows it. */
  title: string;
  /** The page it is on, shown under the title. */
  where: string;
  /** The route to open. */
  to: string;
  /** The element to scroll to once the page is open. */
  id?: string;
  /** Other words people may type for it. */
  words: string;
}

/** The guide's sections, in order (the Guide page builds its contents from this). */
export const GUIDE_SECTIONS: [string, string][] = [
  ['start', 'Set up in 10 minutes'],
  ['daily', 'Your daily routine'],
  ['course', 'Your timetable and the course'],
  ['flags', 'How to flag questions'],
  ['pages', 'What each page does'],
  ['extension', 'Browser extension'],
  ['sync', 'Laptop, iPad and iPhone'],
  ['backup', 'Backup'],
  ['share', 'Share with friends'],
  ['help', 'Questions and problems'],
];

const GUIDE_WORDS: Record<string, string> = {
  share: 'friends classmates share link own data free privacy',
  start: 'first steps begin install onboarding',
  daily: 'routine every day how to use timer tick done',
  course: 'lessons school timetable reviews spaced repetition evening after lesson topics',
  flags: 'markings flag red yellow green pin do not show mark questions colours',
  pages: 'overview menu',
  extension: 'chrome edge firefox install update zip atplq freetas read results prepare',
  sync: 'ipad iphone safari home screen userscripts token gist devices reminders',
  backup: 'export import file restore save',
  help: 'ai assistant chat ask faq problems not working support',
};

export const PLACES: Place[] = [
  { title: 'Today', where: 'Page', to: '/', words: 'plan sets now tick done timer start small home' },
  { title: 'Calendar', where: 'Page', to: '/calendar', words: 'weeks month plan coming days schedule' },
  { title: 'Progress', where: 'Page', to: '/subjects', words: 'subjects scores coverage exam ready readiness statistics stats' },
  { title: 'Needs work', where: 'Progress', to: '/subjects', id: 'find-weak', words: 'weak topics lowest scores worst' },
  { title: 'Coming reviews', where: 'Progress', to: '/subjects', id: 'find-reviews', words: 'spaced repetition due next week' },
  { title: 'Your notes', where: 'Progress', to: '/subjects', id: 'find-notes', words: 'notes topic notes read before test' },
  { title: 'History', where: 'Page', to: '/history', words: 'results past sets scores correct delete log' },
  { title: 'Add a result', where: 'Page', to: '/add', words: 'enter result manually score ipad iphone record new' },
  { title: 'Timetable', where: 'Setup', to: '/timetable', words: 'lessons school import calendar ical ics pdf topics edit' },
  { title: 'Exams', where: 'Setup', to: '/exams', words: 'exam dates' },
  { title: 'Progress tests', where: 'Exams', to: '/exams', id: 'pt-h', words: 'pt progress test dates school exam' },
  { title: 'LBA exams', where: 'Exams', to: '/exams', id: 'lba-h', words: 'lba authority official exam dates booking' },
  { title: 'Question counts', where: 'Setup', to: '/counts', words: 'number of questions totals atplq freetas topics subtopics' },
  { title: 'Setup', where: 'Page', to: '/setup', words: 'more menu all pages' },
  {
    title: 'You and your dates',
    where: 'Settings',
    to: '/settings',
    id: 'set-dates',
    words: 'name plan start course end last day mock weeks last 100',
  },
  { title: 'Appearance', where: 'Settings', to: '/settings', id: 'set-look', words: 'theme dark light mode colours christmas' },
  {
    title: 'Study time',
    where: 'Settings',
    to: '/settings',
    id: 'set-time',
    words: 'minutes hours school day off study day freetas share coverage target speed breaks weekly goal',
  },
  { title: 'Motivation', where: 'Settings', to: '/settings', id: 'set-motivation', words: 'why goal milestones chain streak small start' },
  { title: 'Learn from me', where: 'Settings', to: '/settings', id: 'set-learn', words: 'habits weekday time of day learned adapt' },
  { title: 'Reviews', where: 'Settings', to: '/settings', id: 'set-reviews', words: 'spaced repetition intervals how often' },
  {
    title: 'ATPLQ',
    where: 'Settings',
    to: '/settings',
    id: 'set-atplq',
    words: 'country countries authority germany lba filter real exam questions',
  },
  {
    title: 'Browser extension',
    where: 'Settings',
    to: '/settings',
    id: 'set-ext',
    words: 'chrome edge firefox download install update zip version',
  },
  {
    title: 'ATPLQ on the iPad and iPhone',
    where: 'Settings',
    to: '/settings',
    id: 'set-ios',
    words: 'ipad iphone safari userscripts script atpl prepare new test connect results',
  },
  {
    title: 'Sync between devices',
    where: 'Settings',
    to: '/settings',
    id: 'set-sync',
    words: 'gist token github laptop ipad iphone connect',
  },
  { title: 'Reminders', where: 'Settings', to: '/settings', id: 'set-remind', words: 'notifications push alerts hours morning preview' },
  { title: 'Backup', where: 'Settings', to: '/settings', id: 'set-backup', words: 'export import file restore save reset' },
  ...GUIDE_SECTIONS.map(([id, title]) => ({ title, where: 'Guide', to: '/guide', id, words: GUIDE_WORDS[id] ?? '' })),
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim();

/**
 * The places that fit what was typed, best first: every word typed must start a word of the place's title,
 * page or other words. A match in the title counts most.
 */
export function findPlaces(query: string, places: Place[] = PLACES, max = 8): Place[] {
  const q = norm(query).split(' ').filter(Boolean);
  if (!q.length) return [];
  const scored: [Place, number][] = [];
  for (const p of places) {
    const title = norm(p.title).split(' ');
    const rest = norm(`${p.where} ${p.words}`).split(' ');
    let score = 0;
    for (const w of q) {
      if (title.some((t) => t === w)) score += 4;
      else if (title.some((t) => t.startsWith(w))) score += 3;
      else if (rest.some((t) => t.startsWith(w))) score += 1;
      else {
        score = 0;
        break;
      }
    }
    if (score) scored.push([p, score + (p.where === 'Page' ? 0.5 : 0)]);
  }
  return scored
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([p]) => p);
}
