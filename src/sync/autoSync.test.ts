import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultState } from '../domain/defaults';
import { addDays, today } from '../domain/dates';
import type { PlannerState } from '../domain/types';
import type { SyncPayload } from '../shared/schema';
import { planDay } from '../engine/planner';
import { packState, type CloudDoc } from './cloudData';
import type { InboxDoc } from './inbox';
import type { QuestionsDoc } from './questions';

// a browser's storage and window, as far as the store and the sync use them
const kept = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k),
});
vi.stubGlobal('window', { localStorage, addEventListener: () => {}, removeEventListener: () => {} });

let doc: CloudDoc | null = null;
let box: InboxDoc | null = null;
let questions: QuestionsDoc | null = null;
vi.mock('./firebase', () => ({
  accountError: String,
  questionsStore: async () => ({
    read: async () => questions,
    write: async (d: QuestionsDoc) => {
      questions = d;
      return true;
    },
  }),
  cloudStore: async () => ({
    read: async () => doc,
    write: async (d: CloudDoc) => {
      doc = d;
      return true;
    },
  }),
  inboxStore: async () => ({
    read: async () => box,
    write: async (d: InboxDoc) => void (box = d),
    remove: async () => void (box = null),
  }),
}));

let store: typeof import('../store/useStore').useStore;
let sync: typeof import('./autoSync');
let account: typeof import('./accountSync');
beforeAll(async () => {
  store = (await import('../store/useStore')).useStore;
  sync = await import('./autoSync');
  account = await import('./accountSync');
});

const t = today();
/** An account with finished subjects and today's plan, fixed this morning. */
function mine(): PlannerState {
  const s = defaultState();
  s.settings = { ...s.settings, name: 'Alex', planStart: addDays(t, -30), courseEnd: addDays(t, 90) };
  s.subjectStatus = { '050': 'finished', '010': 'finished' };
  s.exams = [
    { id: 'l1', kind: 'lba', name: 'LBA', date: addDays(t, 120), endDate: addDays(t, 120), subjects: ['010', '050'], prepDays: 0 },
  ];
  s.updatedAt = `${t}T00:00:01.000Z`;
  s.plans = { [t]: { ...planDay(t, s, [], t), createdAt: `${t}T00:00:01.000Z` } };
  return s;
}

describe('signing in on a device without data', () => {
  beforeEach(() => kept.clear());

  it('shows the plan of the account at once', async () => {
    const theirs = mine();
    expect(theirs.plans[t].tasks.length).toBeGreaterThan(0);
    doc = await packState(theirs);
    store.getState().reset();
    store.setState((s) => ({ settings: { ...s.settings, planStart: addDays(t, -30) } }));
    // opening the planner fixes a plan for today, with nothing in it
    store.getState().refreshToday();
    expect(store.getState().plans[t].tasks).toEqual([]);
    account.saveAccount({ uid: 'u' });
    await sync.syncNow();
    expect(sync.useSyncStatus.getState().state).toBe('ok');
    expect(store.getState().settings.name).toBe('Alex');
    expect(store.getState().plans[t].tasks).toEqual(theirs.plans[t].tasks);
  });

  it('plans today again when the account has no plan for it yet', async () => {
    doc = await packState({ ...mine(), plans: {} });
    store.getState().reset();
    store.setState((s) => ({ settings: { ...s.settings, planStart: addDays(t, -30) } }));
    store.getState().refreshToday();
    account.saveAccount({ uid: 'u' });
    await sync.syncNow();
    expect(store.getState().plans[t].tasks.length).toBeGreaterThan(0);
  });
});

describe('results from Safari for the planner on the Home Screen', () => {
  beforeEach(() => kept.clear());
  const read: SyncPayload = {
    schema: 1,
    source: 'atplq',
    capturedAt: `${t}T10:00:00.000Z`,
    attempts: [{ id: 'q1', at: `${t}T09:59:00.000Z`, subject: '050', questions: 20, correct: 16 }],
  };

  it('puts them into the account, only for those with the script', async () => {
    const pending = (await import('../store/useStore')).usePending;
    doc = await packState(mine());
    box = null;
    store.getState().reset();
    account.saveAccount({ uid: 'u' });
    pending.getState().add(read);
    await sync.syncNow();
    expect(box).toBeNull();
    store.getState().updateSettings({ safariScript: true });
    await sync.syncNow();
    expect(box).not.toBeNull();
    // the app on the Home Screen: same account, nothing waiting yet
    kept.delete('atplPlanner.inbox');
    pending.getState().clear();
    await sync.syncNow();
    expect(pending.getState().payloads.atplq?.attempts?.map((a) => a.id)).toEqual(['q1']);
    // checked there
    pending.getState().clear();
    await sync.syncNow();
    expect(box).toBeNull();
  });

  it('sends counts per question that come in while a round runs, and what waits when you switch away', async () => {
    const { useQuestions } = await import('./questions');
    const { addToLadder } = await import('../shared/ladder');
    const { usePending: pending } = await import('../store/useStore');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const heard: Record<string, () => void> = {};
    const page = {
      visibilityState: 'visible',
      addEventListener: (k: string, f: () => void) => (heard[k] = f),
      removeEventListener: () => {},
    };
    vi.stubGlobal('document', page);
    try {
      doc = await packState(mine());
      box = questions = null;
      store.getState().reset();
      store.getState().updateSettings({ safariScript: true });
      account.saveAccount({ uid: 'u' });
      const stop = sync.startAutoSync();
      // the first round reads an empty account; the script hands over its counts just after
      await vi.waitFor(() => expect(sync.useSyncStatus.getState().state).toBe('ok'));
      await sync.syncNow();
      useQuestions.getState().set(addToLadder({}, '901', t, { '1': false }));
      pending.getState().add({ ...read, attempts: [{ ...read.attempts![0], id: 'q9' }] });
      expect(questions).toBeNull();
      expect(sync.passedOn()).toBe(false);
      // off to the planner on the Home Screen before the half second is over
      page.visibilityState = 'hidden';
      heard.visibilitychange();
      await sync.syncNow();
      expect(questions).not.toBeNull();
      expect(sync.passedOn()).toBe(true);
      // and by itself when you stay
      useQuestions.getState().set(addToLadder({}, '902', t, { '2': false }));
      const before = questions;
      await vi.advanceTimersByTimeAsync(600);
      await sync.syncNow();
      expect(questions).not.toBe(before);
      stop();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});
