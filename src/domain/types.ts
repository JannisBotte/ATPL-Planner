export type SubjectCode = '010' | '021' | '022' | '031' | '032' | '033' | '040' | '050' | '061' | '062' | '070' | '081' | '090';

/** A date as YYYY-MM-DD, always in local calendar terms. */
export type ISODate = string;

/** Where questions are practised: the commercial ATPLQ bank or the school's FreeTAS system. */
export type Bank = 'atplq' | 'freetas';

export type Mode =
  | 'unseen' // questions not seen yet
  | 'afterLesson' // the day after a lesson: wrong answers, then unseen, in that topic
  | 'review' // spaced repetition: wrong answers first, then unseen
  | 'wrong' // only incorrectly answered
  | 'mixed' // no progress filter
  | 'mock' // timed exam
  | 'last100' // last real exam questions
  | 'preview'; // before a lesson: skim questions with answers shown, no score

export type ResultInput = 'ask' | 'auto' | 'manual';

export type ExamKind = 'pt' | 'lba';

export interface Exam {
  id: string;
  kind: ExamKind;
  name: string;
  date: ISODate;
  /** Last day for multi-day exams; equals date otherwise. */
  endDate: ISODate;
  subjects: SubjectCode[];
  /** Days before the exam that are used for focused preparation (PT: school question bank first). */
  prepDays: number;
  /** True when there is no school during the prep days, so they count as full study days. */
  noSchoolDuringPrep?: boolean;
  /** Your result per subject in per cent, entered after the exam. */
  scores?: Partial<Record<SubjectCode, number>>;
}

export type LessonKind = 'class' | 'selfStudy' | 'free' | 'holiday' | 'other';

export interface TimetableEntry {
  id: string;
  date: ISODate;
  kind: LessonKind;
  subject?: SubjectCode;
  /** Topic ids taught in this lesson, e.g. ['050-08']. */
  topics?: string[];
  /** Subtopic ids taught in this lesson, when you narrowed it down, e.g. ['050-08-02']. */
  subtopics?: string[];
  title?: string;
  /** Lesson times as HH:MM, if known (calendar import). */
  start?: string;
  end?: string;
  /** Event id from an imported calendar, so a new import updates instead of duplicating. */
  uid?: string;
  source?: 'manual' | 'freetas' | 'atplq' | 'pdf' | 'ical';
}

export interface LessonCorrection {
  kind?: LessonKind;
  subject?: SubjectCode;
  topics?: string[];
  /** Leave this entry out of imports. */
  skip?: boolean;
}

export type DayType = 'school' | 'off' | 'study';

export interface DayProfiles {
  /** Minutes of question practice available on each kind of day. */
  school: number;
  off: number;
  study: number;
}

export type SubjectStatus = 'notStarted' | 'inClass' | 'finished';

/** Numbers a question bank shows for one topic or subtopic. */
export interface BankStat {
  total: number;
  seen: number;
  /** Percent correct over the answered questions, if the bank shows it. */
  correctPct?: number;
  wrongOpen?: number;
  /** Questions per progress test, e.g. { PT5: 50 }, when the bank shows them. */
  pts?: Record<string, number>;
  updatedAt: string; // ISO timestamp
}

/** The answers of a result in one topic or subtopic, as the bank reports them. */
export interface ResultPart {
  /** Topic ('050-01') or subtopic ('050-01-02') id. */
  id: string;
  questions: number;
  correct: number;
}

export interface ResultLog {
  id: string;
  date: ISODate;
  bank: Bank;
  subject: SubjectCode;
  topics: string[];
  subtopics?: string[];
  mode: Mode;
  questions: number;
  pct?: number;
  minutes?: number;
  taskId?: string;
  /** You had marked the set done yourself before the extension read this result of it: the set stays done. */
  closed?: boolean;
  /** One round of a long set, entered by hand: it adds to the set instead of standing for all of it. */
  round?: boolean;
  source: 'manual' | 'extension';
  /** When you last changed it by hand (ISO timestamp): on two devices, the later change counts. */
  edited?: string;
  /** When it was done (a quiz from the bank's history), saved, or when the bank was read (ISO timestamp). */
  at?: string;
  /** The bank's name for it, e.g. a progress test. */
  name?: string;
  /** Correct answers, when known (questions are the answered ones). */
  correct?: number;
  /** A test over your bookmarks before the set's own tests: its answers count, but it is none of those tests. */
  marked?: boolean;
  /** Questions of the test left unanswered (not counted as done). */
  skipped?: number;
  /** Answers per topic or subtopic, when the bank reports them (a finished ATPLQ test does). */
  parts?: ResultPart[];
}

export interface Task {
  id: string;
  bank: Bank;
  subject: SubjectCode;
  mode: Mode;
  topics: string[];
  subtopics?: string[];
  questions: number;
  minutes: number;
  reason: string;
  steps: string[];
  /** Questions of the FreeTAS lesson pool left after this set, when the day's time cut it. */
  more?: number;
  /** Part of the day it fits best, learned from when you score best. */
  when?: 'morning' | 'afternoon' | 'evening' | 'late';
  /** To be answered in the exam's own time, against the clock. */
  timed?: boolean;
  /** Finished tests it takes when that is more than one: a long set in rounds. Missing: one. */
  tests?: number;
  /**
   * What an ATPLQ review found in its topics that day, which decides its tests (engine/reviewMix.ts): questions right
   * only once that are due again (null: not counted), wrong answers open, new ones left.
   */
  mix?: { due: number | null; wrong: number; left: number };
}

export interface DayPlan {
  date: ISODate;
  phase: Phase;
  dayType: DayType;
  minutesAvailable: number;
  tasks: Task[];
  notes: string[];
  createdAt: string;
  /** Share of the study time planned because of how much you usually do on this weekday (1 or missing: all of it). */
  learnedShare?: number;
  /** Minutes added to the day to catch up on what the last days left undone. */
  catchUp?: number;
  /** The last time the open sets changed after the plan was first made that day: which sets came in and which went. */
  changes?: { at: string; added: PlanChange[]; removed: PlanChange[] };
}

/** A set named by what it is, for the note that the plan changed. */
export interface PlanChange {
  bank: Bank;
  subject: SubjectCode;
  mode: Mode;
}

export type Phase = 'before' | 'course' | 'ptPrep' | 'pt' | 'sprint' | 'mock' | 'eve' | 'lba' | 'after';

export interface WeeklyGoal {
  kind: 'minutes' | 'questions';
  value: number;
}

export interface Settings {
  name: string;
  planStart: ISODate;
  /** Last day of school lessons; afterwards every day is a study day. */
  courseEnd: ISODate;
  dayProfiles: DayProfiles;
  /** Weekdays (0 = Sunday) without school by default. */
  weekendDays: number[];
  restDays: ISODate[];
  /** A target for each week (Monday to Sunday) that you set yourself, shown against what you did. */
  weeklyGoal?: WeeklyGoal;
  /** Minutes of focus before the set timer suggests a break: 25 (5 min break), 50 (10 min break) or 0 for none. Default 50. */
  timerBreaks?: 0 | 25 | 50;
  /** Days given mostly or wholly to one subject, chosen by you (optional). */
  focusDays?: Record<ISODate, FocusDay>;
  /** Topics (or single subtopics) you ticked as had in class, with the day you did: open for new questions from then on. */
  taughtTopics?: Record<string, ISODate>;
  /** Topics (or single subtopics) you unticked as not had yet, with the day you did: nothing is planned on them until a later lesson or your tick. */
  notTaught?: Record<string, ISODate>;
  /** Study minutes set for single days ("no time today"), instead of the day's usual time. */
  dayMinutes?: Record<ISODate, number>;
  /** Share of the coverage that should be reached before the mock weeks, 0..1. */
  coverageTarget: number;
  /** Days before the first LBA exam day reserved for mock exams. */
  mockDays: number;
  /** Days before the LBA in which every subject gets the "last 100" set. */
  last100Days: number;
  /** Share of a PT prep day that goes to the school question bank (FreeTAS), 0..1. */
  ptPrepShare: number;
  /** Speed relative to exam time per question (1 = exam pace). Replaced by measured speed once known. */
  speed: number;
  useMeasuredSpeed: boolean;
  /** The first chosen country and authority (kept for older versions); `atplqCountries` holds them all. */
  atplqCountry: string;
  /** Every country and authority chosen in ATPLQ's filter (several can be ticked there). */
  atplqCountries?: string[];
  atplqFilter: string;
  /** Question counts per subject in the ATPLQ filter, if known. */
  atplqSubjectTotals: Partial<Record<SubjectCode, number>>;
  /**
   * Question counts per bank, by subject code ('050'), topic id ('050-09') or subtopic id ('050-09-01'):
   * typed by you, or taken over from the bank's figures once you confirmed them (questionTotalsFrom).
   * The only source of totals; what is not here is estimated from the syllabus weights.
   */
  questionTotals?: Partial<Record<Bank, Record<string, number>>>;
  /** Counts in questionTotals taken over from the bank's own figures (after you confirmed them), not typed by you. */
  questionTotalsFrom?: Partial<Record<Bank, Record<string, 'bank'>>>;
  /** Counts of the bank's figures you chose not to take over, by id: not offered again while they stay the same. */
  questionTotalsDeclined?: Partial<Record<Bank, Record<string, number>>>;
  /** Calendar subscription link (iCal) of the school timetable, if set. */
  calendarUrl?: string;
  /** When the calendar link was last read (ISO timestamp). */
  calendarSyncedAt?: string;
  /** Corrections made in the import check, by lesson title; later imports reuse them. */
  lessonMap?: Record<string, LessonCorrection>;
  /** Days before a progress test in which its subjects get extra weight. Default 21. */
  ptFocusDays?: number;
  /** Earlier form of resultInput: false meant 'auto'. */
  askBeforeSync?: boolean;
  /**
   * How results get into the planner: read by the extension after you confirm ('ask', default),
   * read by the extension without asking ('auto'), or only what you enter yourself ('manual').
   */
  resultInput?: ResultInput;
  /** How reviews (spaced repetition) are spaced. Missing: the standard preset. */
  review?: ReviewSettings;
  /** What the planner learns from how you study and uses for the plan; each part is on unless set to false. */
  learn?: { pace?: boolean; weekdays?: boolean; timeOfDay?: boolean; catchUp?: boolean; memory?: boolean };
  /** Keeping going: your own reason, whether ranks, badges and the chain show (on unless false), and the badges already shown. */
  motivation?: Motivation;
  /** Your names for the bookmark categories in ATPLQ (engine/bookmarks.ts), or false for one you do not use. Missing: the planner's names. */
  bookmarks?: Partial<Record<string, string | false>>;
  /** The extension sets "Review later" and "Last look" in ATPLQ for you (off unless true). */
  autoBookmark?: boolean;
  /** The extension puts calculations and charts you get wrong into those categories (off unless true). */
  autoSort?: boolean;
  /** Where the flight of each study day goes (airport code): chosen before the first set, else kept once it took off. */
  flights?: Record<ISODate, string>;
  /** Missions done: the Monday of the week and the day it was done. Each brought a joker (engine/mission.ts). */
  missions?: Record<ISODate, ISODate>;
  /** No longer used (kept for data saved with 0.18): the day each subject was exam-ready for the first time. */
  ready?: Partial<Record<SubjectCode, ISODate>>;
  /** Set once the planner's Safari script ran on an iPad or iPhone: the Home Screen app, which cannot see it, then offers Prepare too. */
  safariScript?: boolean;
  /** Your devices work together: a planner on one, ATPLQ on another (src/link/). Off unless true. */
  together?: boolean;
  /** One-time questions on Today already answered (e.g. 'xmas-2026'), so they are not asked again. */
  asked?: string[];
}

/** A day given to one subject: most of the day's time ('most', about 70 %) or all of it ('all'). */
export interface FocusDay {
  subject: SubjectCode;
  share: 'most' | 'all';
}

/** A destination you chose: the next round trip from flight number `at` on goes there. */
export interface FlightRequest {
  /** Airport code. */
  to: string;
  /** Flights flown when you chose it. */
  at: number;
  /** Full days (every planned set done) you had then: the next full day earns the next choice. */
  full: number;
}

export interface Motivation {
  /** In your own words: why you are doing this. Shown on the days it is hard. */
  why?: string;
  /** Ranks, badges and the chain of study days; on unless false. */
  game?: boolean;
  /** Ids of badges already announced on Today. */
  seen?: string[];
  /** Destinations chosen before the journey began (see engine/journey.ts), the first one first. */
  requests?: FlightRequest[];
}

export type ReviewPreset = 'gentle' | 'standard' | 'intense';

export interface ReviewSettings {
  preset: ReviewPreset;
  /** Score needed to move a topic on, %. Default 75 (the exam pass mark). */
  keepMark?: number;
  /** After a score under keepMark: go back one step (default) or start again. */
  afterMiss?: 'back' | 'restart';
  /** Most of a normal day's time for reviews, 0..1. Default 0.45. */
  share?: number;
  /** Own gaps in days, used instead of the preset's. */
  intervals?: number[];
  /** Shorten gaps so a subject's topics come back before its next exam. Default true. */
  beforeExams?: boolean;
}

export interface TopicNote {
  text: string;
  /** When it was last changed (ISO): the newest wins in a sync. */
  at: string;
}

/** Topics you set for one lesson, kept apart from the timetable so they outlast a new calendar import. */
export interface LessonTopicsSet {
  topics: string[];
  subtopics?: string[];
  /** When they were set (ISO): the newest wins in a sync. */
  at: string;
}

/** Questions of a topic in ATPLQ that were wrong and right only once since (engine/openQuestions.ts). */
export interface OpenQuestions {
  n: number;
  /** From when enough of them are worth another look. */
  again: ISODate;
  /** Last day the topic was answered in ATPLQ, as far as counted. */
  last: ISODate;
}

export interface PlannerState {
  version: 1;
  updatedAt: string;
  settings: Settings;
  subjectStatus: Partial<Record<SubjectCode, SubjectStatus>>;
  exams: Exam[];
  timetable: TimetableEntry[];
  logs: ResultLog[];
  /** Bank statistics by topic or subtopic id, from the extension. */
  bankStats: Record<Bank, Record<string, BankStat>>;
  /** Plans fixed on the morning of their day. */
  plans: Record<ISODate, DayPlan>;
  /** Last extension sync per source. */
  lastSync: Partial<Record<Bank, string>>;
  /** Ids of deleted logs, so a sync with another device does not bring them back. */
  deletedLogs: string[];
  /**
   * Per bank, from when its quiz history is used (ISO timestamp): quizzes before are already in the
   * answers taken from its figures. Quizzes after are offered once each, by id, however late they arrive.
   */
  historyFrom?: Partial<Record<Bank, string>>;
  /** Your own notes per topic id ('050-07'); an empty text is a note deleted, kept so a sync does not bring it back. */
  notes?: Record<string, TopicNote>;
  /**
   * Topics you set for a lesson, by its slot (see `lessonSlot`). A new import of the calendar or a sync with a
   * device whose timetable is older takes them from here, so you set them once.
   */
  lessonTopics?: Record<string, LessonTopicsSet>;
  /** Per topic, worked out on each device from the count per question: not merged by a sync. */
  openQuestions?: Record<string, OpenQuestions>;
  /**
   * When parts were last changed on this device (ISO timestamps), so a sync keeps the newest of each part:
   * `settings.<key>`, `status.<subject>`, `exams`, `timetable`, `plan.<date>` (a rebuilt plan). `*` is the
   * time of the copy before these stamps were kept; a part without its own stamp counts from then.
   */
  changed?: Record<string, string>;
}
