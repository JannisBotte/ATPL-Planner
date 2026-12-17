import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { PlannerState } from '../domain/types';
import { syncRound, type GistConfig } from './gistSync';
import { stampChanges } from './merge';

/** A tiny stand-in for the gist API: one gist, ETags, and a log of the requests. */
function fakeGitHub() {
  let content: string | null = null;
  let version = 0;
  const calls: string[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const headers = (init.headers ?? {}) as Record<string, string>;
    calls.push(`${method} ${url.replace('https://api.github.com/gists', '')}`);
    const etag = `"v${version}"`;
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ETag: etag, 'Content-Type': 'application/json' } });
    if (url.endsWith('?per_page=100')) return json(content == null ? [] : [{ id: 'g1', files: { 'atpl-planner.json': {} } }]);
    if (method === 'POST' || method === 'PATCH') {
      content = JSON.parse(init.body as string).files['atpl-planner.json'].content;
      version++;
      return json({ id: 'g1' }, method === 'POST' ? 201 : 200);
    }
    if (headers['If-None-Match'] === etag) return new Response(null, { status: 304, headers: { ETag: etag } });
    return json({ id: 'g1', files: content == null ? {} : { 'atpl-planner.json': { content, truncated: false } } });
  });
  vi.stubGlobal('fetch', fetch);
  return {
    calls,
    get content() {
      return content;
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

const at = (m: number) => `2027-01-10T10:${String(m).padStart(2, '0')}:00.000Z`;
function change(s: PlannerState, m: number, patch: Partial<PlannerState>): PlannerState {
  return { ...s, ...patch, updatedAt: at(m), changed: stampChanges(s, patch, at(m)) };
}

/** A device: its data and its sync settings, as the app keeps them. */
function deviceOf(state: PlannerState) {
  const d = { state, cfg: { token: 't' } as GistConfig };
  return {
    d,
    async sync() {
      const r = await syncRound(d.cfg, () => d.state);
      if (r.state) d.state = r.state;
      d.cfg = r.cfg;
      return r;
    },
  };
}

describe('sync with the gist', () => {
  it('brings a second device the first one’s data and settings, and then stays quiet', async () => {
    const gh = fakeGitHub();
    const base = { ...defaultState(), updatedAt: at(0) };
    const laptop = deviceOf(change(base, 1, { settings: { ...base.settings, name: 'Jo', review: { preset: 'gentle' } } }));
    await laptop.sync();
    expect(gh.content).toContain('"Jo"');

    const ipad = deviceOf(defaultState());
    await ipad.sync();
    expect(ipad.d.state.settings.name).toBe('Jo');
    expect(ipad.d.state.settings.review).toEqual({ preset: 'gentle' });
    await laptop.sync();

    // nothing changed anywhere: both only ask whether the gist changed
    gh.calls.length = 0;
    const r1 = await laptop.sync();
    const r2 = await ipad.sync();
    expect([r1.pushed, r2.pushed]).toEqual([false, false]);
    expect(gh.calls.every((c) => c.startsWith('GET'))).toBe(true);
  });

  it('sends a change made on one device to the other', async () => {
    fakeGitHub();
    const base = { ...defaultState(), updatedAt: at(0) };
    const laptop = deviceOf(change(base, 1, { settings: { ...base.settings, name: 'Jo' } }));
    await laptop.sync();
    const ipad = deviceOf(defaultState());
    await ipad.sync();

    ipad.d.state = change(ipad.d.state, 5, { settings: { ...ipad.d.state.settings, mockDays: 28 } });
    expect((await ipad.sync()).pushed).toBe(true);
    laptop.d.state = change(laptop.d.state, 6, { subjectStatus: { '050': 'finished' } });
    await laptop.sync();
    await ipad.sync();
    for (const s of [laptop.d.state, ipad.d.state]) {
      expect(s.settings).toMatchObject({ name: 'Jo', mockDays: 28 });
      expect(s.subjectStatus).toEqual({ '050': 'finished' });
    }
  });
});
