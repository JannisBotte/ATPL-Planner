import { describe, expect, it } from 'vitest';
import { mergeAttempts, type SyncPayload } from '../shared/schema';
import { inboxRound, type InboxDoc, type InboxStore, type Seen, type Waiting } from './inbox';

const read = (at: string, ...ids: string[]): SyncPayload => ({
  schema: 1,
  source: 'atplq',
  capturedAt: at,
  attempts: ids.map((id) => ({ id, at, subject: '050', questions: 20, correct: 15 })),
});

function setup() {
  const m = { doc: null as InboxDoc | null, writes: 0, clock: 0 };
  const store: InboxStore = {
    read: async () => m.doc,
    write: async (d) => {
      m.doc = d;
      m.writes++;
    },
    remove: async () => void (m.doc = null),
  };
  const device = () => {
    const d = {
      waiting: {} as Waiting,
      seen: null as Seen | null,
      add: (p: SyncPayload) => {
        const old = d.waiting[p.source];
        d.waiting = { ...d.waiting, [p.source]: { ...p, attempts: mergeAttempts(old?.attempts, p.attempts) } };
      },
      sync: async () => {
        d.seen = await inboxRound(store, d.seen, () => d.waiting, d.add, new Date(Date.UTC(2027, 0, 1, 0, 0, ++m.clock)));
      },
      ids: () => (d.waiting.atplq?.attempts ?? []).map((a) => a.id).sort(),
    };
    return d;
  };
  return { m, safari: device(), app: device() };
}

describe('results waiting in the account', () => {
  it('shows tests read in Safari on the other device, and goes once they are checked there', async () => {
    const { m, safari, app } = setup();
    safari.add(read('2027-01-01T10:00:00Z', 'a'));
    await safari.sync();
    await app.sync();
    expect(app.ids()).toEqual(['a']);
    // nothing new: no more writes
    await app.sync();
    await safari.sync();
    expect(m.writes).toBe(1);
    // checked in the app
    app.waiting = {};
    await app.sync();
    expect(m.doc).toBeNull();
    // Safari still holds them until it takes the planner data over: not offered again
    await safari.sync();
    expect(m.doc).toBeNull();
    await app.sync();
    expect(app.ids()).toEqual([]);
  });

  it('passes on the next test too', async () => {
    const { safari, app } = setup();
    safari.add(read('2027-01-01T10:00:00Z', 'a'));
    await safari.sync();
    await app.sync();
    app.waiting = {};
    await app.sync();
    safari.waiting = {};
    await safari.sync();
    safari.add(read('2027-01-01T11:00:00Z', 'b'));
    await safari.sync();
    await app.sync();
    expect(app.ids()).toEqual(['b']);
  });

  it('keeps the tests of both devices', async () => {
    const { m, safari, app } = setup();
    safari.add(read('2027-01-01T10:00:00Z', 'a'));
    app.add(read('2027-01-01T10:05:00Z', 'b'));
    await safari.sync();
    await app.sync();
    await safari.sync();
    expect(safari.ids()).toEqual(['a', 'b']);
    expect(app.ids()).toEqual(['a', 'b']);
    await app.sync();
    await safari.sync();
    const writes = m.writes;
    await app.sync();
    await safari.sync();
    expect(m.writes).toBe(writes);
  });

  it('ignores a copy it cannot read', async () => {
    const { m, app } = setup();
    m.doc = { v: 1, data: 'nonsense', writtenAt: 'x' };
    await app.sync();
    expect(app.ids()).toEqual([]);
  });
});
