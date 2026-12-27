import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import { FREETAS_PT_POOLS } from '../domain/freetasPts';
import { SUBJECT } from '../domain/syllabus';
import type { Exam, PlannerState, ResultLog, SubjectCode } from '../domain/types';
import { examSheet, sheetDays } from './examSheet';

const exam = (x: Partial<Exam>): Exam => ({ id: x.name ?? 'e', kind: 'pt', name: 'PT 3', date: '2027-02-10', endDate: '2027-02-10', prepDays: 5, subjects: [], ...x }) as Exam; // prettier-ignore
let n = 0;
const log = (topic: string, questions: number, pct: number): ResultLog =>
  ({ id: `l${n++}`, date: '2027-02-01', bank: 'freetas', subject: topic.slice(0, 3) as SubjectCode, topics: [topic], mode: 'unseen', questions, pct, source: 'manual' }) as ResultLog; // prettier-ignore
const state = (exams: Exam[], more: Partial<PlannerState> = {}): PlannerState => ({ ...defaultState(), exams, ...more });
const EVE = '2027-02-09';

describe('the sheet before an exam', () => {
  it('is there the day before and on the day', () => {
    const s = state([exam({ subjects: ['050'] })]);
    expect(sheetDays(s, '2027-02-08')).toEqual([]);
    expect(sheetDays(s, EVE)).toEqual(['2027-02-10']);
    expect(sheetDays(s, '2027-02-10')).toEqual(['2027-02-10']);
    expect(examSheet(s, EVE, EVE)).toBeNull();
  });

  it('names only what the test asks: the topics with most wrong first, then those with a note', () => {
    const [key, pool] = Object.entries(FREETAS_PT_POOLS).find(([, p]) => Object.keys(p).length >= 5)!;
    const asked = Object.keys(pool);
    const code = asked.map((t) => t.slice(0, 3)).find((c, _, a) => a.filter((x) => x === c).length >= 2) as SubjectCode;
    const [a, b] = asked.filter((t) => t.startsWith(code));
    const other = SUBJECT[code].topics.map((t) => t.id).find((t) => !pool[t]);
    const s = state([exam({ name: `PT ${key.replace(/\D/g, '')}`, subjects: [code] })], {
      logs: [log(a, 40, 80), log(b, 60, 50), ...(other ? [log(other, 100, 10)] : [])],
      notes: { [a]: { text: ' QNH ', at: '2027-02-01' }, ...(other ? { [other]: { text: 'no', at: '2027-02-01' } } : {}) },
    });
    const sheet = examSheet(s, '2027-02-10', EVE)!;
    expect(sheet.subjects).toHaveLength(1);
    expect(sheet.subjects[0].topics.map((t) => t.id)).toEqual([b, a]);
    expect(sheet.subjects[0].topics[1].note).toBe('QNH');
    expect(sheet).toMatchObject({ notes: 1, wrongTopics: 2 });
  });

  it('stays short with many subjects, and takes each LBA day for itself', () => {
    const day = (i: number, subjects: SubjectCode[]) => exam({ id: `x${i}`, kind: 'lba', name: `LBA day ${i}`, date: `2027-06-0${i}`, endDate: `2027-06-0${i}`, subjects }); // prettier-ignore
    const logs = SUBJECT['050'].topics.map((t) => log(t.id, 50, 60));
    const s = state([day(1, ['010', '050']), day(2, ['050', '040', '021', '022', '031', '032', '033'])], { logs });
    expect(examSheet(s, '2027-06-01', '2027-05-31')!.subjects.map((x) => [x.code, x.topics.length])).toEqual([['010', 0], ['050', 3]]); // prettier-ignore
    const second = examSheet(s, '2027-06-02', '2027-06-01')!;
    expect(second.subjects.find((x) => x.code === '050')!.topics).toHaveLength(1);
  });
});
