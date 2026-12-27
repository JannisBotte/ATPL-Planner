import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SYNC_SCHEMA, type SyncPayload } from '../../src/shared/schema';
import { clearPending, getPending, queue } from './storage';

let kept: Record<string, unknown> = {};
vi.stubGlobal('chrome', {
  storage: {
    local: {
      get: async (k: string) => (k in kept ? { [k]: structuredClone(kept[k]) } : {}),
      set: async (v: object) => void Object.assign(kept, structuredClone(v)),
    },
  },
});
const read = (source: 'atplq' | 'freetas', at: string): SyncPayload => ({ schema: SYNC_SCHEMA, source, capturedAt: at, stats: [] });

describe('figures waiting for the planner', () => {
  beforeEach(() => {
    kept = {};
  });

  it('keeps what came in after the planner was handed the rest', async () => {
    await Promise.all([queue(read('atplq', '2026-12-01T10:00:00Z'))]);
    await queue(read('atplq', '2026-12-01T10:05:00Z'));
    await clearPending({ atplq: '2026-12-01T10:00:00Z' });
    expect((await getPending()).atplq?.capturedAt).toBe('2026-12-01T10:05:00Z');
    await clearPending({ atplq: '2026-12-01T10:05:00Z' });
    expect(await getPending()).toEqual({});
  });

  it('keeps both banks when they save at the same moment', async () => {
    await Promise.all([queue(read('atplq', '2026-12-01T10:00:00Z')), queue(read('freetas', '2026-12-01T10:00:01Z'))]);
    expect(Object.keys(await getPending()).sort()).toEqual(['atplq', 'freetas']);
  });
});
