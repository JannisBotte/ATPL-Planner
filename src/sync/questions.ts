/**
 * How well each question sits (shared/ladder.ts), the same on every device: counted by the extension or the Safari
 * script, kept in this browser and, beside the planner data, in the account.
 */
import { create } from 'zustand';
import { mergeLadders, readLadder, sameLadder, type Ladder } from '../shared/ladder';
import { MAX_DATA, unzipText, zipText } from './cloudData';

const KEY = 'atplPlanner.questions';
const load = (): Ladder => {
  try {
    return readLadder(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return {};
  }
};

export const useQuestions = create<{ ladder: Ladder; set: (l: Ladder) => void; add: (l: Ladder) => void }>((set, get) => ({
  ladder: load(),
  set: (ladder) => {
    if (sameLadder(ladder, get().ladder)) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(ladder));
    } catch {
      // no room in this browser: the account and the extension still have it
    }
    set({ ladder });
  },
  add: (l) => get().set(mergeLadders(get().ladder, l)),
}));

export interface QuestionsDoc {
  v: 1;
  /** gzip of the ladder as JSON, base64. */
  data: string;
  writtenAt: string;
}
export interface QuestionsStore {
  read(): Promise<QuestionsDoc | null>;
  /** Writes only if the account still holds the copy written at `seen` (none: no copy yet). */
  write(d: QuestionsDoc, seen: string | undefined): Promise<boolean>;
  remove(): Promise<void>;
}

/**
 * One round: takes in what the account knows and adds what is only here. When another device writes in between, it starts
 * over. `adopt`: what is here belongs to someone else and is replaced.
 */
export async function questionsRound(store: QuestionsStore, adopt = false, now = new Date()): Promise<void> {
  if (adopt) useQuestions.getState().set({});
  for (let left = 3; left > 0; left--) {
    const doc = await store.read();
    // from a newer planner: left as it is
    if (doc && doc.v !== 1) return;
    const theirs = doc ? readLadder(JSON.parse(await unzipText(doc.data))) : {};
    useQuestions.getState().add(theirs);
    const all = useQuestions.getState().ladder;
    if (sameLadder(all, theirs)) return;
    const data = await zipText(JSON.stringify(all));
    if (data.length > MAX_DATA || (await store.write({ v: 1, data, writtenAt: now.toISOString() }, doc?.writtenAt))) return;
  }
}
