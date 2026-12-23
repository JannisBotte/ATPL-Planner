import { describe, expect, it, vi } from 'vitest';
import type { PreparedSet } from '../../src/shared/schema';
import { safariChrome } from './safariChrome';

/** Userscripts' storage, shared by every tab the script runs in. */
function device() {
  const kept: Record<string, unknown> = {};
  const opened: string[] = [];
  const gm = {
    getValue: async (k: string) => structuredClone(kept[k]),
    setValue: async (k: string, v: unknown) => void (kept[k] = structuredClone(v)),
    openInTab: async (u: string) => void opened.push(u),
  };
  return { kept, opened, tab: () => safariChrome(gm, '1.2.3') };
}
const set = { bank: 'atplq', subject: '050', topics: ['050-01'], questions: 20, at: 1 } as unknown as PreparedSet;
const prepare = { kind: 'prepare', set };

describe('the extension’s calls in Safari', () => {
  it('hands a prepared set to a new ATPLQ tab, once', async () => {
    const d = device();
    const planner = d.tab();
    const reply = await new Promise((done) => planner.chrome.runtime.sendMessage(prepare, done));
    expect(reply).toEqual({ ok: true });
    expect(d.opened).toEqual(['https://app.atplquestions.com/test']);
    const atplq = d.tab().chrome.runtime;
    expect(await atplq.sendMessage({ kind: 'prepared-get' })).toMatchObject({ set: { subject: '050', topics: ['050-01'] } });
    await atplq.sendMessage({ kind: 'prepared-used' });
    expect(await atplq.sendMessage({ kind: 'prepared-get' })).toEqual({ set: undefined });
  });

  it('opens only ATPLQ addresses it was told', async () => {
    const d = device();
    const { runtime } = d.tab().chrome;
    await runtime.sendMessage({ kind: 'new-test-url', url: 'https://example.com/test' } as { kind: string });
    await runtime.sendMessage(prepare);
    await runtime.sendMessage({ kind: 'new-test-url', url: 'https://app.atplquestions.com/new-test' } as { kind: string });
    await runtime.sendMessage(prepare);
    expect(d.opened).toEqual(['https://app.atplquestions.com/test', 'https://app.atplquestions.com/new-test']);
  });

  it('tells a tab that comes to the front what another one stored', async () => {
    const d = device();
    const planner = d.tab();
    const bank = d.tab();
    const heard = vi.fn();
    planner.chrome.storage.onChanged.addListener(heard);
    expect(await planner.chrome.storage.local.get('pending')).toEqual({});
    await planner.wake();
    expect(heard).not.toHaveBeenCalled();
    await bank.chrome.storage.local.set({ pending: { atplq: { stats: [] } } });
    await planner.wake();
    expect(heard).toHaveBeenCalledWith({ pending: { newValue: { atplq: { stats: [] } } } }, 'local');
    await planner.wake();
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
