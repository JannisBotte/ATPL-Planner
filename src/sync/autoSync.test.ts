import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultState } from '../domain/defaults';
import { addDays, today } from '../domain/dates';
import type { PlannerState } from '../domain/types';
import { planDay } from '../engine/planner';
import { packState, type CloudDoc } from './cloudData';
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
