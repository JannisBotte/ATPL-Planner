/**
 * Short explanations shown when you hover over (or tap) a term with a dotted underline.
 * Put `data-tip={TIP.x}` on an element; the one tooltip in App shows it.
 */
import type { Bank, Mode, Phase } from '../domain/types';

export const MODE_TIP: Record<Mode, string> = {
  unseen: 'Questions you have not answered yet. They count most for coverage. Flag what you guessed or found hard.',
  afterLesson:
    'The evening after a lesson: first every question of its topics you got wrong, then new ones. It fixes what class covered while it is fresh.',
  review: 'Spaced repetition: a topic comes back after some days. Test 1 is every wrong answer, test 2 new questions for the rest.',
  wrong: 'Only questions you answered wrong in these topics, until they are right.',
  mixed: 'Seen and unseen questions mixed, no progress filter. Keeps a topic warm; it adds no coverage.',
  mock: 'A full exam: as many questions and minutes as the real one, timed. Aim for 85 % or more.',
  last100: 'ATPLQ’s last 100 real exam questions of the subject, timed like the exam, in the last days before the LBA.',
  preview: 'Before a lesson: skim questions with the answers shown, so class makes more sense. Not scored.',
};

export const BANK_TIP: Record<Bank, string> = {
  atplq: 'ATPL Questions, the main bank for the LBA exams: new questions, reviews and wrong answers.',
  freetas: 'FreeTAS, for progress test prep: its questions follow what your school asks in the PTs.',
};

export const PHASE_TIP: Record<Phase, string> = {
  before: 'Your plan has not started yet (Settings › You and your dates).',
  course: 'Lessons are running: new questions follow what class covered, and reviews keep earlier topics alive.',
  ptPrep: 'The days before a progress test: its subjects come first, with FreeTAS sets for the test.',
  pt: 'Progress test day.',
  sprint: 'Lessons are over: the whole question bank, subject by subject, until the mock weeks.',
  mock: 'The weeks before the LBA: mock exams and wrong answers, to get exam-ready.',
  eve: 'The day before an LBA exam: a short, light set only. Rest well.',
  lba: 'Your LBA exams are on.',
  after: 'All exams done.',
};

export const TIP = {
  progressToday: 'Sets done of today’s plan. Doing more than planned is fine: every answer counts.',
  timeLeft: 'Study time still open today: what you set for this kind of day in Settings, minus the sets done, plus any catch-up.',
  nextExam: 'Your next progress test or LBA exam (Exams page).',
  phase: 'Where you are in the course; the plan works differently in each phase. The bar shows the way to the LBA.',
  inClass: 'How far your school is with the subject. It decides when the subject gets new questions.',
  seen: 'Coverage: share of the bank’s questions you have answered at least once, from your results in History.',
  score:
    'What an exam would show today: the last 3 days of every topic, each topic by its share of the questions, and half of it your last 2 mocks once you have some. 75 % passes, 85 % is safe.',
  topicScore: 'Percent correct on the last 3 days you practised it, every question counting the same.',
  freetas: 'Score in FreeTAS, for progress test prep.',
  mocks: 'Your last mock exams of the subject.',
  lastPractised: 'The last day you answered questions of it. Long ago means it is due for a review.',
  openWrong: 'About how many questions of this topic you answered wrong and have not got right since.',
  examReady: 'At least the coverage target seen, and the score and last 2 mocks at 85 % or more.',
  quickLine: 'The set at a glance: subject, topics, what to pick under My progress in ATPLQ, and how many questions.',
} as const;
