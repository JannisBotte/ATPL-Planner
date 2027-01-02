/** What the search in the app bar can find: pages, parts of pages and guide sections. No React here, so it can be tested. */
import { addDays, fmtDate, isISODate, weekday } from '../domain/dates';
import { SUBJECTS } from '../domain/syllabus';
import type { Exam, ISODate, SubjectCode } from '../domain/types';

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
  /** What it is, when it is not a page, a setting or a guide section. */
  kind?: 'subject' | 'topic' | 'subtopic' | 'exam' | 'day';
  subject?: SubjectCode;
  /** The topic it belongs to (topics and subtopics). */
  topic?: string;
}

/** The guide's sections, in order (the Guide page builds its contents from this). */
export const GUIDE_SECTIONS: [string, string][] = [
  ['start', 'Set up in 10 minutes'],
  ['daily', 'Your daily routine'],
  ['course', 'Your timetable and the course'],
  ['bookmarks', 'Bookmarks in ATPLQ'],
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
  bookmarks: 'bookmark flag markings red yellow green mark save questions category review later formula trap ask',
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
  {
    title: 'Logbook',
    where: 'Page',
    to: '/logbook',
    words: 'licence stamps passed flights map globe world passport rank badges momentum streak motivation',
  },
  { title: 'Needs work', where: 'Progress', to: '/subjects?show=work', id: 'find-weak', words: 'weak topics lowest scores worst' },
  {
    title: 'Pace and habits',
    where: 'Progress',
    to: '/subjects?show=you',
    words: 'speed time per question slow quick topics weeks chart score on course mock weeks track behind',
  },
  { title: 'Coming reviews', where: 'Progress', to: '/subjects?show=work', id: 'find-reviews', words: 'spaced repetition due next week' },
  {
    title: 'If the LBA were today',
    where: 'Progress',
    to: '/subjects',
    id: 'find-forecast',
    words: 'forecast estimate pass score lba likely',
  },
  { title: 'Your notes', where: 'Progress', to: '/subjects', id: 'find-notes', words: 'notes topic notes read before test' },
  { title: 'History', where: 'Page', to: '/history', words: 'results past sets scores correct delete log' },
  { title: 'Practise', where: 'Page', to: '/practise', words: 'practice own set topic choose pick train extra more ueben üben' },
  { title: 'Add a result', where: 'Page', to: '/add', words: 'enter result manually score ipad iphone record new' },
  { title: 'Timetable', where: 'Setup', to: '/timetable', words: 'lessons school import calendar ical ics pdf topics edit' },
  { title: 'Exams', where: 'Setup', to: '/exams', words: 'exam dates' },
  { title: 'Progress tests', where: 'Exams', to: '/exams', id: 'pt-h', words: 'pt progress test dates school exam' },
  { title: 'LBA exams', where: 'Exams', to: '/exams', id: 'lba-h', words: 'lba authority official exam dates booking' },
  { title: 'Your exam sheet', where: 'Today', to: '/sheet', words: 'sheet notes evening before exam read wrong topics' },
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
  {
    title: 'Bookmarks in ATPLQ: names',
    where: 'Settings',
    to: '/settings',
    id: 'set-bookmarks',
    words: 'bookmark categories own names flags',
  },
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

/** Everyday and German words for the subjects, next to their names. */
const SUBJECT_WORDS: Record<SubjectCode, string> = {
  '010': 'air law luftrecht icao',
  '021': 'agk systems engine electrics hydraulics triebwerk technik',
  '022': 'inst instruments instrumente autopilot',
  '031': 'mb mass balance weight beladung schwerpunkt',
  '032': 'perf takeoff landing flugleistung',
  '033': 'fpm fuel flight planning monitoring flugplanung',
  '040': 'hpl human factors menschliches leistungsvermoegen',
  '050': 'met weather wetter meteorologie',
  '061': 'gnav general navigation charts',
  '062': 'rnav radio navigation vor ils gnss funknavigation',
  '070': 'ops operational procedures verfahren',
  '081': 'pof aerodynamics lift drag aerodynamik',
  '090': 'com communications radio vfr ifr sprechfunk',
};

/** Every subject, topic and subtopic of the syllabus: opens it on the Progress page. */
export const SYLLABUS_PLACES: Place[] = SUBJECTS.flatMap((x) => {
  const to = `/subjects?open=${x.code}`;
  return [
    {
      title: `${x.short} ${x.name}`,
      where: `Subject ${x.code}`,
      to,
      id: `subj-${x.code}`,
      words: SUBJECT_WORDS[x.code] ?? '',
      kind: 'subject' as const,
      subject: x.code,
    },
    ...x.topics.flatMap((t) => [
      {
        title: `${t.id} ${t.title}`,
        where: x.name,
        to: `${to}&topic=${t.id}`,
        words: x.short,
        kind: 'topic' as const,
        subject: x.code,
        topic: t.id,
      },
      ...t.subtopics.map((u) => ({
        title: `${u.id} ${u.title}`,
        where: `${x.name} › ${t.title}`,
        to: `${to}&topic=${t.id}`,
        words: x.short,
        kind: 'subtopic' as const,
        subject: x.code,
        topic: t.id,
      })),
    ]),
  ];
});

/** Your exams by name, for example "PT 3". */
export const examPlaces = (exams: Exam[]): Place[] =>
  exams.map((e) => ({
    title: e.name,
    where: `Exam on ${fmtDate(e.date)}`,
    to: '/exams',
    id: e.kind === 'pt' ? 'pt-h' : 'lba-h',
    words: e.kind === 'pt' ? 'progress test exam' : 'lba exam',
    kind: 'exam' as const,
  }));

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const pad = (n: number) => String(n).padStart(2, '0');

/** The day meant by "tomorrow", "friday", "15 jan", "15.1." or "2027-01-15"; null when the text is not a day. */
export function parseDay(text: string, today: ISODate): ISODate | null {
  const q = text.trim().toLowerCase();
  if (q === 'tomorrow') return addDays(today, 1);
  if (q === 'yesterday') return addDays(today, -1);
  const wd = q.length >= 3 ? WEEKDAYS.findIndex((w) => w.startsWith(q)) : -1;
  // the next one after today
  if (wd >= 0) return addDays(today, ((wd - weekday(today) + 6) % 7) + 1);
  let d = 0;
  let m = 0;
  let y = '';
  let hit = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(q);
  if (hit) [y, m, d] = [hit[1], +hit[2], +hit[3]];
  else if ((hit = /^(\d{1,2})[./]\s?(\d{1,2})[./]?\s?(\d{4})?$/.exec(q))) [d, m, y] = [+hit[1], +hit[2], hit[3] ?? ''];
  else {
    const a = /^(\d{1,2})\.?\s*([a-z]{3,9})\.?\s*(\d{4})?$/.exec(q);
    const b = /^([a-z]{3,9})\.?\s*(\d{1,2})(?:\s+(\d{4}))?$/.exec(q);
    const name = a?.[2] ?? b?.[1];
    if (!name) return null;
    m = MONTHS.indexOf(name.slice(0, 3)) + 1;
    d = +(a?.[1] ?? b![2]);
    y = a?.[3] ?? b?.[3] ?? '';
  }
  const iso = (year: string | number) => `${year}-${pad(m)}-${pad(d)}`;
  const real = (s: string) => m >= 1 && m <= 12 && d >= 1 && isISODate(s) && addDays(s, 0) === s;
  if (y) return real(iso(y)) ? iso(y) : null;
  // without a year: the coming one, or a day of the last two months
  const year = +today.slice(0, 4);
  return [year - 1, year, year + 1].map(iso).find((s) => real(s) && s >= addDays(today, -60)) ?? null;
}

/** The plan of the day that was typed, if it was a day. */
export function dayPlace(query: string, today: ISODate): Place | null {
  const d = parseDay(query, today);
  if (!d) return null;
  return {
    title: fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    where: d < today ? 'What you did that day' : 'The plan of that day',
    to: `/day/${d}`,
    words: '',
    kind: 'day',
  };
}

/**
 * "practise wind" or "üben 050-02": the topics that fit, each opening a set of your own there. Empty when the query does
 * not begin like that, or names no topic.
 */
export function practisePlaces(query: string, max = 5): Place[] {
  const m = /^\s*(?:practi[cs]e|train|üben|ueben|übe)\s+(.+)$/i.exec(query);
  if (!m) return [];
  return findPlaces(
    m[1],
    SYLLABUS_PLACES.filter((p) => p.kind !== 'subject'),
    max,
  ).map((p) => ({
    ...p,
    where: `Practise · ${p.where}`,
    to: `/practise?topic=${p.kind === 'subtopic' ? p.title.split(' ')[0] : p.topic}`,
  }));
}

const ALL: Place[] = [...PLACES, ...SYLLABUS_PLACES];
/** Between equal matches: pages and subjects first, single topics after everything else. */
const RANK: Partial<Record<NonNullable<Place['kind']>, number>> = { subject: 0.6, topic: -0.6, subtopic: -1.2 };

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
export function findPlaces(query: string, places: Place[] = ALL, max = 8): Place[] {
  const q = norm(query).split(' ').filter(Boolean);
  if (!q.length) return [];
  const whole = q.join(' ');
  const scored: [Place, number][] = [];
  for (const p of places) {
    const title = norm(p.title).split(' ');
    const rest = norm(`${p.where} ${p.words}`).split(' ');
    let score = 0;
    for (const w of q) {
      // an everyday word for a subject ("weather") is as good as its name
      if (title.some((t) => t === w) || (p.kind === 'subject' && rest.includes(w))) score += 4;
      else if (title.some((t) => t.startsWith(w))) score += 3;
      // the topics of a subject typed by name come before words that only begin like it
      else if (p.kind === 'topic' && rest.includes(w)) score += 2.5;
      else if (rest.some((t) => t.startsWith(w))) score += 1;
      else {
        score = 0;
        break;
      }
    }
    if (!score) continue;
    // a subject's number means the subject
    if (p.kind === 'subject' && p.subject === whole) score += 5;
    // "050-02" means that topic, not every one with these numbers in it
    if (q.length > 1 && title.join(' ').startsWith(whole)) score += 2;
    scored.push([p, score + (p.where === 'Page' ? 0.5 : 0) + (p.kind ? (RANK[p.kind] ?? 0) : 0)]);
  }
  return scored
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([p]) => p);
}
