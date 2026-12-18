import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import { subtopicById, topicById } from '../domain/syllabus';
import type { PlannerState, SubjectCode } from '../domain/types';
import { subjectTotalOf, topicTotalOf } from '../engine/model';
import { ATPLQ_LIST, ATPLQ_LIST_SUBJECTS, atplqListRows } from './atplqList';
import { bankTotalChanges, takeTotals } from './bankTotals';

const topics = Object.keys(ATPLQ_LIST).filter((id) => !subtopicById(id));

describe('ATPLQ question list', () => {
  it('names only topics and subtopics of the syllabus', () => {
    expect(Object.keys(ATPLQ_LIST).filter((id) => !(subtopicById(id) ?? topicById(id)))).toEqual([]);
  });

  it('adds up: each topic is the sum of its subtopics, each subject the total ATPLQ shows', () => {
    for (const t of topics) {
      const subs = Object.entries(ATPLQ_LIST).filter(([id]) => id.startsWith(t + '-'));
      if (subs.length) expect([t, subs.reduce((a, [, n]) => a + n, 0)]).toEqual([t, ATPLQ_LIST[t]]);
    }
    for (const [code, total] of Object.entries(ATPLQ_LIST_SUBJECTS))
      expect(topics.filter((t) => t.startsWith(code)).reduce((a, t) => a + ATPLQ_LIST[t], 0)).toBe(total);
  });

  it('becomes your ATPLQ counts once taken over', () => {
    const s0 = defaultState();
    const changes = bankTotalChanges(s0, 'atplq', atplqListRows(), '2026-12-18');
    expect(changes.find((c) => c.id === '010')?.to).toBe(1593);
    const s: PlannerState = { ...s0, settings: takeTotals(s0, 'atplq', changes) };
    expect(subjectTotalOf(s, '010', 'atplq')).toEqual({ v: 1593, source: 'parts' });
    expect(topicTotalOf(s, '010-07', 'atplq').v).toBe(323);
    for (const [code, total] of Object.entries(ATPLQ_LIST_SUBJECTS))
      expect([code, subjectTotalOf(s, code as SubjectCode, 'atplq').v]).toEqual([code, total]);
    expect(subjectTotalOf(s, '061', 'atplq').source).toBe('estimate');
    expect(subjectTotalOf(s, '010', 'freetas').source).toBe('estimate');
    expect(bankTotalChanges(s, 'atplq', atplqListRows(), '2026-12-18')).toEqual([]);
  });
});
