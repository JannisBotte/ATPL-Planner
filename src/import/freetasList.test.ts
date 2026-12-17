import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import { topicById } from '../domain/syllabus';
import type { PlannerState } from '../domain/types';
import { subjectTotalOf, topicTotalOf } from '../engine/model';
import { bankTotalChanges, takeTotals } from './bankTotals';
import { FREETAS_LIST, freetasListRows } from './freetasList';

describe('FreeTAS question list', () => {
  it('names only topics of the syllabus, 4941 questions in all', () => {
    expect(Object.keys(FREETAS_LIST).filter((id) => !topicById(id) || topicById(id)!.subject.code !== id.slice(0, 3))).toEqual([]);
    expect(Object.values(FREETAS_LIST).reduce((a, b) => a + b, 0)).toBe(4941);
  });

  it('becomes your FreeTAS counts once taken over: topics, and each subject as the sum of its topics', () => {
    const s0 = defaultState();
    const changes = bankTotalChanges(s0, 'freetas', freetasListRows(), '2026-12-17');
    expect(changes.filter((c) => /^\d{3}$/.test(c.id)).map((c) => [c.id, c.to])).toContainEqual(['050', 860]);
    expect(changes.length).toBe(Object.keys(FREETAS_LIST).length + 11);
    const s: PlannerState = { ...s0, settings: takeTotals(s0, 'freetas', changes) };
    expect(subjectTotalOf(s, '050', 'freetas')).toEqual({ v: 860, source: 'entered' });
    expect(topicTotalOf(s, '050-09', 'freetas')).toEqual({ v: 178, source: 'entered' });
    // a topic not in the bank yet has next to no questions there
    expect(topicTotalOf(s, '050-06', 'freetas').v).toBe(1);
    // subjects not in any of the tests stay estimated; ATPLQ is untouched
    expect(subjectTotalOf(s, '070', 'freetas').source).toBe('estimate');
    expect(subjectTotalOf(s, '050', 'atplq').source).toBe('estimate');
    // taken over: nothing left to offer
    expect(bankTotalChanges(s, 'freetas', freetasListRows(), '2026-12-17')).toEqual([]);
  });

  it('leaves a count you typed yourself unticked', () => {
    const s0 = defaultState();
    const s: PlannerState = { ...s0, settings: { ...s0.settings, questionTotals: { freetas: { '050-09': 150 } } } };
    const c = bankTotalChanges(s, 'freetas', freetasListRows(), '2026-12-17').find((x) => x.id === '050-09');
    expect(c).toMatchObject({ from: 150, to: 178, mine: true });
  });
});
