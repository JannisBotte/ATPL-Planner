/** Shared by the bank content scripts: read the page now and whenever it changes (single-page apps). */
import type { Bank } from '../../src/domain/types';
import { SYNC_SCHEMA, type SyncPayload } from '../../src/shared/schema';
import { queue } from './storage';

export function watch(source: Bank, read: () => Omit<SyncPayload, 'schema' | 'source' | 'capturedAt'> | null) {
  let last = '';
  let timer: number | undefined;
  const run = () => {
    const data = read();
    if (!data || (!data.stats?.length && !data.exams?.length && !data.timetable?.length)) return;
    const key = JSON.stringify(data);
    if (key === last) return;
    last = key;
    void queue({ schema: SYNC_SCHEMA, source, capturedAt: new Date().toISOString(), ...data });
  };
  run();
  new MutationObserver(() => {
    clearTimeout(timer);
    timer = window.setTimeout(run, 800);
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
