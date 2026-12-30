/**
 * What the count per question (shared/ladder.ts) means for a topic: how many questions were right only once since they
 * were wrong, from when enough of them are ripe for another look, and where something keeps going wrong. Pure.
 */
import { addDays } from '../domain/dates';
import { subtopicById } from '../domain/syllabus';
import type { ISODate, OpenQuestions } from '../domain/types';
import { marksOf, placeOf, standing, type Ladder } from '../shared/ladder';

/** Days until a question right on one day, or on two of three, is worth another look: the second time comes later. */
const GAPS = [3, 7];
/** From this many ripe questions on a topic comes back for them. */
export const RIPE_MIN = 5;
/** From this many questions wrong three times or more a subtopic is named to read up on. */
export const STUCK_MIN = 2;

const topicOf = (place: string) => (/^\d{3}-\d{2}/.test(place) ? place.slice(0, 6) : null);

/**
 * Per topic, for planning the day `date`. Answers of that day itself do not count yet, so a plan does not change under
 * your hands while you answer. Topics without enough such questions are left out.
 */
export function openQuestions(ladder: Ladder, date: ISODate): Record<string, OpenQuestions> {
  const by = new Map<string, { ripe: ISODate[]; last: ISODate }>();
  for (const v of Object.values(ladder)) {
    const topic = topicOf(placeOf(v));
    const marks = marksOf(v).filter((m) => m[0] < date);
    if (!topic || !marks.length) continue;
    const t = by.get(topic) ?? { ripe: [], last: '' };
    by.set(topic, t);
    const last = marks.at(-1)![0];
    if (last > t.last) t.last = last;
    const s = standing(marks);
    if (s.wrongs && s.stage === 'once') t.ripe.push(addDays(last, GAPS[s.days - 1] ?? GAPS[1]));
  }
  const out: Record<string, OpenQuestions> = {};
  for (const [id, { ripe, last }] of [...by].sort(([a], [b]) => (a < b ? -1 : 1)))
    if (ripe.length >= RIPE_MIN) out[id] = { n: ripe.length, again: ripe.sort()[RIPE_MIN - 1], last };
  return out;
}

export interface Now {
  /** Right again, not yet safe, per topic. */
  once: Record<string, number>;
  /** Wrong three times or more and not safe, per subtopic. */
  stuck: Record<string, number>;
}
const NOW = new WeakMap<Ladder, Now>();

/** The same as of now, for what a set and the exam sheet say. */
export function questionsNow(ladder: Ladder): Now {
  const had = NOW.get(ladder);
  if (had) return had;
  const now: Now = { once: {}, stuck: {} };
  for (const v of Object.values(ladder)) {
    const place = placeOf(v);
    const s = standing(marksOf(v));
    const topic = topicOf(place);
    if (topic && s.stage === 'once') now.once[topic] = (now.once[topic] ?? 0) + 1;
    if (s.wrongs >= 3 && s.stage !== 'safe' && subtopicById(place)) now.stuck[place] = (now.stuck[place] ?? 0) + 1;
  }
  NOW.set(ladder, now);
  return now;
}

/** The subtopic in these topics (none given: in the subject) where most questions keep going wrong; null when there is none. */
export function hardest(now: Now, subject: string, topics: string[]): { id: string; title: string; n: number } | null {
  const [id, n] =
    Object.entries(now.stuck)
      .filter(([k, x]) => x >= STUCK_MIN && (topics.length ? topics.includes(k.slice(0, 6)) : k.startsWith(`${subject}-`)))
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] ?? [];
  const title = id && subtopicById(id)?.subtopic.title;
  return id && title ? { id, title, n: n! } : null;
}
