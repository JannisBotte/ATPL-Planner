/**
 * Turns a timetable text (calendar event, PDF line) into a timetable entry: which subject,
 * which syllabus topics, and whether it is a lesson, self-study, a free day or an exam.
 * Works with EASA codes ("050-09", "MET 13"), short names, English and German subject names,
 * and words of the topic titles ("Climatology" → 050-13). The user checks the result before import.
 */
import { SUBJECT, SUBJECTS } from '../domain/syllabus';
import type { LessonKind, SubjectCode } from '../domain/types';

export interface Match {
  kind: LessonKind;
  subject?: SubjectCode;
  topics: string[];
  /** The text looks like a progress test or exam. */
  exam: boolean;
}

const ALIAS: Record<string, SubjectCode> = { '071': '070', '091': '090', '092': '090' };

/** Names a subject goes by, lower case. Longer names are tried first. */
const NAMES: Record<SubjectCode, string[]> = {
  '010': ['air law', 'luftrecht', 'law', 'alw'],
  '021': [
    'aircraft general knowledge',
    'airframe',
    'systems',
    'powerplant',
    'electrics',
    'electrical systems',
    'aircraft systems',
    'flugzeugsysteme',
    'triebwerke',
    'elektrik',
    'agk',
    'luftfahrzeugkunde',
    'flugzeugkunde',
    'technik',
  ],
  '022': ['instrumentation', 'instruments', 'instrumentenkunde', 'inst'],
  '031': ['mass and balance', 'mass & balance', 'm&b', 'masse und schwerpunkt', 'beladung', 'm+b', 'w&b', 'w+b', 'mb'],
  '032': ['performance', 'flugleistung', 'perf'],
  '033': ['flight planning', 'flugplanung', 'fpm', 'fpl', 'fp'],
  '040': ['human performance', 'human factors', 'menschliches leistungsvermögen', 'hpl', 'hp'],
  '050': ['meteorology', 'meteorologie', 'meteo', 'wetterkunde', 'met'],
  '061': ['general navigation', 'allgemeine navigation', 'gnav', 'gen nav', 'navigation'],
  '062': ['radio navigation', 'funknavigation', 'rnav', 'radio nav'],
  '070': ['operational procedures', 'betriebliche verfahren', 'ops', 'op'],
  '081': ['principles of flight', 'grundlagen des fliegens', 'aerodynamik', 'aerodynamics', 'pof'],
  '090': [
    'communications',
    'communication',
    'kommunikation',
    'sprechfunk',
    'vfr com',
    'ifr com',
    'radiotelephony',
    'radio telephony',
    'com',
  ],
};

// German compounds ("Weihnachtsferien", "Brückentag") have no word boundary before the key word
const FREE = /(holiday|ferien|feiertag|urlaub|vacation|brückentag)|\b(frei|free day|day off|no school|kein unterricht)\b/i;
/\b(holiday|holidays|public holiday|bank holiday|ferien|feiertag|urlaub|vacation|frei|free day|day off|no school|kein unterricht)\b/i;
const TEACHERS = /\(\s*[A-ZÄÖÜ]{2,4}(?:\s*[/,&]\s*[A-ZÄÖÜ]{2,4})*\s*\)\s*$/m;
const SELF = /\b(self[- ]?study|selbst(lern|studium)\w*|lernzeit|study time|e-?learning)\b/i;
const EXAM = /\b(progress test|pt ?\d+|zwischenprüfung|prüfung|exam|klausur|mock|test)\b/i;

const STOP = new Set(
  'and the of for with from into in on at to a an or by its other general introduction definitions procedures principles basic basics systems system'.split(
    ' ',
  ),
);
const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-zäöüß0-9 ]+/g, ' ')
    .split(' ')
    .filter((w) => w.length > 3 && !STOP.has(w));

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&');

export function findSubject(text: string): SubjectCode | undefined {
  const code = /\b(0(?:10|21|22|31|32|33|40|50|61|62|70|71|81|90|91|92))\b/.exec(text);
  if (code) return ALIAS[code[1]] ?? (code[1] as SubjectCode);
  const low = ` ${text.toLowerCase()} `;
  const all = (Object.entries(NAMES) as [SubjectCode, string[]][])
    .flatMap(([c, ns]) => ns.map((n) => [c, n] as const))
    .sort((a, b) => b[1].length - a[1].length);
  for (const [c, n] of all) if (new RegExp(`(^|[^a-zäöüß])${escapeRe(n)}([^a-zäöüß]|$)`).test(low)) return c;
  return undefined;
}

function findTopics(text: string, subject: SubjectCode): string[] {
  const sub = SUBJECT[subject];
  const out = new Set<string>();
  // explicit learning-objective codes: 050-09, 050.09, 71.02.03
  for (const m of text.matchAll(/\b0?(\d{2})[-. ](\d{2})\b/g)) {
    const c = ALIAS['0' + m[1]] ?? '0' + m[1];
    if (c === subject && sub.topics.some((t) => t.code === m[2])) out.add(`${subject}-${m[2]}`);
  }
  if (out.size) return [...out];
  // words of topic and subtopic titles
  // the subject's own name ("Mass and Balance", "Principles of Flight") says nothing about the topic
  const own = new Set(words(`${sub.name} ${NAMES[subject].join(' ')}`));
  const w = new Set(words(text).filter((x) => !own.has(x)));
  let best: { id: string; score: number }[] = [];
  for (const t of sub.topics) {
    const tw = words(t.title);
    const hit = tw.filter((x) => w.has(x)).length;
    const subHit = Math.max(0, ...t.subtopics.map((s) => words(s.title).filter((x) => w.has(x)).length));
    const score = hit * 2 + subHit;
    if (score >= 2) best.push({ id: t.id, score });
  }
  best = best.sort((a, b) => b.score - a.score);
  return best.length ? best.filter((b) => b.score === best[0].score).map((b) => b.id) : [];
}

export function matchLesson(text: string): Match {
  // links and mail addresses would match short names such as "com"
  const t = text
    .replace(/https?:\/\/\S+|www\.\S+|\S+@\S+/gi, ' ')
    // the teachers' initials at the end, "(AHA/TRT)": "HP" or "FP" there are no subject
    .replace(TEACHERS, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const exam = EXAM.test(t) && !SELF.test(t);
  if (FREE.test(t) && !exam) return { kind: /ferien|holiday|vacation|feiertag|urlaub/i.test(t) ? 'holiday' : 'free', topics: [], exam };
  const subject = findSubject(t);
  const topics = subject ? findTopics(t, subject) : [];
  const kind: LessonKind = exam ? 'other' : SELF.test(t) ? 'selfStudy' : subject ? 'class' : 'other';
  return { kind, subject, topics, exam };
}

/** Key under which a correction made by the user is remembered, so the next import uses it. */
export const lessonKey = (title: string) => title.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 80);

export const subjectList = SUBJECTS;
