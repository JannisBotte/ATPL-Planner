import { beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (msg: unknown, sender: unknown, reply: (r: unknown) => void) => unknown;
const heard: Listener[] = [];
let tabs: { id: number; windowId: number; url: string }[] = [];
/** What each tab's script answers; none: it no longer hears the extension. */
let answers: Record<number, unknown> = {};
const log: string[] = [];
const local: Record<string, unknown> = {};
const area = {
  get: async (k: string) => (k in local ? { [k]: structuredClone(local[k]) } : {}),
  set: async (v: object) => void Object.assign(local, structuredClone(v)),
};
vi.stubGlobal('chrome', {
  runtime: { id: 'me', onMessage: { addListener: (f: Listener) => heard.push(f) } },
  storage: { local: area, session: area },
  windows: { update: async () => undefined },
  tabs: {
    query: async () => tabs,
    sendMessage: async (id: number) => {
      if (!(id in answers)) throw new Error('no receiver');
      return answers[id];
    },
    update: async (id: number, p: { url?: string }) => void log.push(p.url ? `load ${id} ${p.url}` : `show ${id}`),
    create: async (p: { url: string }) => void log.push(`new ${p.url}`),
  },
});

const prepare = async () => {
  log.length = 0;
  await new Promise((done) => heard.forEach((f) => f({ kind: 'prepare', set: { subject: '050' } }, { id: 'me' }, done)));
  return log.join(', ');
};
const tab = (id: number, path: string) => ({ id, windowId: 1, url: `https://app.atplquestions.com${path}` });
const NEW = 'https://app.atplquestions.com/test';

describe('Prepare in ATPLQ', () => {
  beforeEach(async () => {
    if (!heard.length) await import('./background');
  });

  it('uses an open tab, one on New Test first, and opens one when there is none', async () => {
    tabs = [];
    expect(await prepare()).toBe(`new ${NEW}`);
    tabs = [tab(1, '/dashboard'), tab(2, '/test')];
    answers = { 1: { ok: true }, 2: { ok: true } };
    expect(await prepare()).toBe('show 2');
  });

  it('leaves a test you are in the middle of alone', async () => {
    tabs = [tab(1, '/study/123456')];
    answers = { 1: { ok: true, inTest: true } };
    expect(await prepare()).toBe(`new ${NEW}`);
    // also in a tab that no longer hears the extension
    answers = {};
    expect(await prepare()).toBe(`new ${NEW}`);
    tabs = [tab(1, '/study/123456'), tab(2, '/dashboard')];
    answers = { 1: { ok: true, inTest: true }, 2: { ok: true, inTest: false } };
    expect(await prepare()).toBe('show 2');
    // finished: its tab is used again
    answers = { 1: { ok: true, inTest: false } };
    tabs = [tab(1, '/study/123456')];
    expect(await prepare()).toBe('show 1');
  });

  it('loads New Test afresh in a tab from before an update', async () => {
    tabs = [tab(1, '/dashboard')];
    answers = {};
    expect(await prepare()).toBe(`load 1 ${NEW}`);
  });
});
