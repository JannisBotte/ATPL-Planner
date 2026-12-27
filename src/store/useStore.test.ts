import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { PlannerState } from '../domain/types';

// a browser's storage and window, as far as the store uses them
const kept = new Map<string, string>();
let onStorage: ((e: unknown) => void) | undefined;
vi.stubGlobal('localStorage', {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k),
});
vi.stubGlobal('window', {
  localStorage,
  addEventListener: (_: string, f: (e: unknown) => void) => (onStorage = f),
  removeEventListener: () => (onStorage = undefined),
});

const KEY = 'atplPlanner.v1';
let store: typeof import('./useStore');
beforeAll(async () => {
  store = await import('./useStore');
});
const saved = () => JSON.parse(kept.get(KEY)!).state as PlannerState;
const withNote = (): PlannerState => ({
  ...defaultState(),
  notes: { '050-07': { text: 'mine', at: '2026-12-01T00:00:00Z' } },
  lessonTopics: { slot: { topics: ['050-07'], at: '2026-12-01T00:00:00Z' } },
  historyFrom: { atplq: '2026-12-01T00:00:00Z' },
});

describe('the data in this browser', () => {
  beforeEach(() => store.useStore.getState().reset());

  it('keeps nothing of the one before when it is replaced or cleared', () => {
    const { replaceAll, reset, restore } = store.useStore.getState();
    for (const clear of [reset, () => replaceAll(defaultState()), () => restore(JSON.stringify(defaultState()))]) {
      replaceAll(withNote());
      expect(saved().notes).toBeDefined();
      clear();
      expect(store.useStore.getState().notes).toBeUndefined();
      expect(saved()).not.toHaveProperty('notes');
      expect(saved()).not.toHaveProperty('lessonTopics');
      expect(saved()).not.toHaveProperty('historyFrom');
    }
  });

  it('takes over what another tab saved, so its next change does not write older data back', () => {
    const stop = store.followOtherTabs();
    const other = { ...withNote(), subjectStatus: { '050': 'finished' as const } };
    const text = JSON.stringify({ state: other, version: 1 });
    kept.set(KEY, text);
    onStorage!({ key: KEY, newValue: text });
    expect(store.useStore.getState().subjectStatus).toEqual({ '050': 'finished' });
    // taking it over writes nothing, or two tabs would answer each other for ever
    expect(kept.get(KEY)).toBe(text);
    store.useStore.getState().setSubjectStatus('010', 'inClass');
    expect(saved().subjectStatus).toEqual({ '050': 'finished', '010': 'inClass' });
    expect(saved().notes).toBeDefined();
    // the other tab cleared the data: gone here too
    const empty = JSON.stringify({ state: defaultState(), version: 1 });
    kept.set(KEY, empty);
    onStorage!({ key: KEY, newValue: empty });
    expect(store.useStore.getState().notes).toBeUndefined();
    stop();
  });
});
