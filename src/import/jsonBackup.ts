import { defaultState } from '../domain/defaults';
import type { PlannerState } from '../domain/types';

export const exportState = (s: PlannerState) => JSON.stringify(s, null, 1);

/** Reads a backup; fills in anything a newer version added. Throws on data that is not a planner backup. */
export function importState(text: string): PlannerState {
  const o = JSON.parse(text);
  if (!o || o.version !== 1 || typeof o.settings !== 'object') throw new Error('This is not an ATPL Planner backup.');
  const d = defaultState();
  return {
    ...d,
    ...o,
    settings: { ...d.settings, ...o.settings, dayProfiles: { ...d.settings.dayProfiles, ...o.settings.dayProfiles } },
    bankStats: { atplq: o.bankStats?.atplq ?? {}, freetas: o.bankStats?.freetas ?? {} },
    deletedLogs: Array.isArray(o.deletedLogs) ? o.deletedLogs : [],
  };
}
