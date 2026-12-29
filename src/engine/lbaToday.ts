/** "If the LBA were today": which subjects you would likely pass, how that moved, and the one topic that helps most. Pure. */
import { addDays } from '../domain/dates';
import { SUBJECTS } from '../domain/syllabus';
import type { ISODate, PlannerState, SubjectCode } from '../domain/types';
import { lbaForecast, type LbaEstimate, type LbaGain } from './insights';
import { buildModel, type Model } from './model';
import { phaseOf, writtenSubjects } from './phases';
import { availableTopics } from './planner';

/** Looked back this many days to say how the count moved. */
export const LBA_BACK = 14;

export interface LbaToday {
  /** Every subject still to be written, the ones that need you most first. */
  rows: LbaEstimate[];
  pass: number;
  /** How many it was LBA_BACK days ago; null without results from then. */
  before: number | null;
  next: (LbaGain & { code: SubjectCode }) | null;
}

const ORDER: Record<LbaEstimate['outlook'], number> = { risk: 0, close: 1, early: 2, pass: 3, open: 4 };

/** Null before the first ATPLQ result and once every exam is written. */
export function lbaToday(state: PlannerState, date: ISODate, model?: Model): LbaToday | null {
  // exam days without their subjects say nothing about what is written, the end of the last one does
  if (phaseOf(date, state).phase === 'after') return null;
  const written = writtenSubjects(state, date);
  const codes = SUBJECTS.map((x) => x.code).filter((c) => !written.has(c));
  const m = model ?? buildModel(state, addDays(date, 1), 'atplq');
  const rows = lbaForecast(state, codes, m).sort((a, b) => ORDER[a.outlook] - ORDER[b.outlook] || (a.est ?? 0) - (b.est ?? 0));
  if (!rows.some((r) => r.est != null)) return null;
  const passed = (rs: LbaEstimate[]) => rs.filter((r) => r.outlook === 'pass').length;
  const back = addDays(date, 1 - LBA_BACK);
  const before = state.logs.some((l) => l.date < back && l.bank === 'atplq')
    ? passed(lbaForecast(state, codes, buildModel(state, back, 'atplq')))
    : null;
  // where it is needed first: a subject at risk before a close call; only topics you have had
  let next: LbaToday['next'] = null;
  for (const level of ['risk', 'close', 'early'] as const) {
    for (const r of rows.filter((x) => x.outlook === level)) {
      const had = new Set(availableTopics(state, r.code, date));
      const g = r.gains.find((x) => had.has(x.topic));
      if (g && (!next || g.points > next.points)) next = { ...g, code: r.code };
    }
    if (next) break;
  }
  return { rows, pass: passed(rows), before, next };
}
