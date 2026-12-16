/**
 * Merges data from the browser extension into the planner state.
 * ATPLQ statistics also become result logs: what was answered since the last snapshot, with its score.
 */
import { uid } from '../domain/id';
import { subtopicById, topicById } from '../domain/syllabus';
import type { ISODate, PlannerState, ResultLog } from '../domain/types';
import { isSyncPayload, type SyncPayload } from '../shared/schema';

export function applySync(state: PlannerState, payload: SyncPayload, date: ISODate): PlannerState {
  if (!isSyncPayload(payload)) return state;
  const bank = payload.source;
  const stats = { ...state.bankStats[bank] };
  const logs: ResultLog[] = [];
  for (const row of payload.stats ?? []) {
    const ref = subtopicById(row.id) ?? topicById(row.id);
    if (!ref || ref.subject.code !== row.subject) continue;
    const prev = stats[row.id];
    if (prev && prev.updatedAt >= payload.capturedAt) continue;
    const answered = row.seen - (prev?.seen ?? 0);
    if (prev && answered > 0) {
      // score of the new answers: change in correct answers over change in answered
      const before = ((prev.correctPct ?? 0) / 100) * prev.seen;
      const after = ((row.correctPct ?? 0) / 100) * row.seen;
      const pct =
        row.correctPct != null && prev.correctPct != null ? Math.max(0, Math.min(100, ((after - before) / answered) * 100)) : undefined;
      const isSub = 'subtopic' in ref;
      logs.push({
        id: uid('x'),
        date,
        bank,
        subject: row.subject,
        topics: [ref.topic.id],
        subtopics: isSub ? [row.id] : undefined,
        mode: 'unseen',
        questions: answered,
        pct: pct == null ? undefined : Math.round(pct),
        source: 'extension',
      });
    }
    stats[row.id] = {
      total: row.total,
      seen: row.seen,
      correctPct: row.correctPct,
      wrongOpen: row.wrongOpen,
      updatedAt: payload.capturedAt,
    };
  }
  const exams = payload.exams?.length
    ? [...state.exams.filter((e) => !payload.exams!.some((x) => x.id === e.id)), ...payload.exams]
    : state.exams;
  const timetable = payload.timetable?.length
    ? [
        ...state.timetable.filter((e) => e.source !== bank || !payload.timetable!.some((x) => x.date === e.date)),
        ...payload.timetable.map((e) => ({ ...e, source: bank })),
      ]
    : state.timetable;
  return {
    ...state,
    bankStats: { ...state.bankStats, [bank]: stats },
    logs: [...state.logs, ...logs],
    exams,
    timetable,
    lastSync: { ...state.lastSync, [bank]: payload.capturedAt },
  };
}
