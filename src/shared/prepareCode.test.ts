import { describe, expect, it } from 'vitest';
import type { PreparedSet } from './schema';
import { decodeSet, encodeSet } from './prepareCode';

const set: PreparedSet = {
  bank: 'atplq',
  subject: '050',
  topics: ['050-01', '050-06'],
  subtopics: ['050-06-02'],
  questions: 80,
  progress: 'Incorrectly answered',
  realExam: true,
  countries: ['Germany (LBA)', 'Austria (Austro Control)'],
  kind: 'study',
  label: 'MET 050-01, 050-06 · test 1: every wrong answer',
  at: 1797716775589,
};

describe('the set handed to the Safari bookmark', () => {
  it('goes there and back, also with spaces and line breaks around it', () => {
    const code = encodeSet(set);
    expect(code.startsWith('ATPLP1:')).toBe(true);
    expect(code).toMatch(/^ATPLP1:[A-Za-z0-9_-]+$/);
    expect(decodeSet(code)).toEqual(set);
    expect(decodeSet(`\n  ${code.slice(0, 20)}\n${code.slice(20)}  \n`)).toEqual(set);
  });
  it('takes nothing else', () => {
    expect(decodeSet('hello')).toBeNull();
    expect(decodeSet('ATPLP1:!!!')).toBeNull();
    expect(decodeSet(encodeSet({ ...set, subject: '05' }))).toBeNull();
    expect(decodeSet(encodeSet({ ...set, topics: ['<img>'] }))).toBeNull();
    expect(decodeSet(encodeSet({ ...set, questions: -1 }))).toBeNull();
    expect(decodeSet(encodeSet({ ...set, kind: 'other' as 'study' }))).toBeNull();
    expect(decodeSet(encodeSet({ ...set, countries: ['x'.repeat(61)] }))).toBeNull();
    expect(decodeSet(encodeSet({ ...set, countries: [1 as unknown as string] }))).toBeNull();
    const { countries: _c, ...old } = set;
    expect(decodeSet(encodeSet(old))).toEqual(old);
  });
});
