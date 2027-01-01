import { subtopicById, topicById } from '../domain/syllabus';
import type { Bank, ISODate, PlannerState, Task } from '../domain/types';
import { addDays } from '../domain/dates';
import { stepsFor } from './clickpath';
import { withMix } from './reviewMix';
import { EXTRA_PREFIX } from './extra';
import { buildModel, type Model } from './model';
import { hadSoFar, setSubtopics } from './phases';
import { minutesFor } from './planner';

/** What to practise in a topic you picked yourself. */
export type PractiseKind = 'unseen' | 'wrong' | 'mixed';
export const PRACTISE_KINDS: PractiseKind[] = ['unseen', 'wrong', 'mixed'];
export const PRACTISE_SIZES = [10, 20, 30, 40, 60];
/** From this many open wrong answers on, clearing them is offered first. */
const WRONG_FIRST = 10;

/** A topic or subtopic you picked, with what the bank still has for you there. */
export interface PractisePick {
  topic: string;
  subtopic?: string;
  total: number;
  seen: number;
  /** Questions not seen yet. */
  left: number;
  /** Wrong answers still open, for the whole topic (the banks do not say it per subtopic). */
  wrong: number;
  score: number | null;
  lastPractice: ISODate | null;
  /** The kind to start with: many open wrong answers first, then new questions, then a mix. */
  kind: PractiseKind;
}

/** The figures of a topic (050-02) or subtopic (050-02-01) for a set of your own; nothing for an unknown id. Pure. */
export function practisePick(
  state: PlannerState,
  date: ISODate,
  id: string,
  bank: Bank = 'atplq',
  model?: Model,
): PractisePick | undefined {
  const topic = id.slice(0, 6);
  const subtopic = id.length > 6 ? id : undefined;
  if (!topicById(topic) || (subtopic && !subtopicById(subtopic))) return undefined;
  const m = (model ?? buildModel(state, addDays(date, 1), bank)).topics[topic];
  const total = Math.round(subtopic ? (m.subTotal[subtopic] ?? 0) : m.total);
  const seen = Math.min(total, Math.round(subtopic ? (m.subSeen[subtopic] ?? 0) : m.seen));
  const left = total - seen;
  const wrong = Math.round(state.bankStats[bank]?.[topic]?.wrongOpen ?? m.wrongOpen);
  const kind = wrong >= WRONG_FIRST ? 'wrong' : left > 0 ? 'unseen' : 'mixed';
  return { topic, subtopic, total, seen, left, wrong, score: m.score, lastPractice: m.lastPractice, kind };
}

/** How many questions a kind has to offer: a set is never bigger than that. */
export const practiseMax = (p: PractisePick, kind: PractiseKind) => (kind === 'unseen' ? p.left : kind === 'wrong' ? p.wrong : p.total);

const OWN = 'own-';
/** Whether a set is one you picked yourself, and which topic, kind and bank it was. */
export function practiseOf(taskId: string): { topic: string; kind: PractiseKind; bank: Bank } | undefined {
  const m = new RegExp(`^${EXTRA_PREFIX}\\d{4}-\\d\\d-\\d\\d-${OWN}(atplq|freetas)-(unseen|wrong|mixed)-(\\d{3}-\\d\\d(?:-\\d\\d)?)`).exec(
    taskId,
  );
  return m ? { bank: m[1] as Bank, kind: m[2] as PractiseKind, topic: m[3] } : undefined;
}

/**
 * A set in a topic you picked yourself, on top of the plan. It is saved like an extra set. The id is the same as long
 * as the set is not done; once it is, the next one of the same kind gets a new id, so both results count. Pure.
 */
export function practiseSet(
  state: PlannerState,
  date: ISODate,
  pick: PractisePick,
  kind: PractiseKind,
  size: number,
  bank: Bank = 'atplq',
): Task {
  const ref = topicById(pick.topic)!;
  const code = ref.subject.code;
  const questions = Math.max(1, Math.min(size, practiseMax(pick, kind) || size));
  const subtopics = pick.subtopic ? [pick.subtopic] : setSubtopics({ topics: [pick.topic] }, hadSoFar(state, date));
  const set = {
    bank,
    subject: code,
    mode: kind,
    topics: [pick.topic],
    ...(subtopics ? { subtopics } : {}),
    questions,
    minutes: Math.max(1, minutesFor(state, { bank, subject: code, mode: kind, topics: [pick.topic], subtopics, questions })),
    reason: 'You picked this topic yourself.',
  };
  const base = `${EXTRA_PREFIX}${date}-${OWN}${bank}-${kind}-${pick.subtopic ?? pick.topic}`;
  const used = new Set(state.logs.filter((l) => l.date === date).map((l) => l.taskId));
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}.${n}`;
  return withMix({ ...set, id, steps: stepsFor(set, state.settings, pick.wrong) }, state, date);
}
