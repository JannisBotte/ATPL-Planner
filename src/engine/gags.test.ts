import { describe, expect, it } from 'vitest';
import type { ResultLog } from '../domain/types';
import { gagFor } from './gags';

const log = (pct: number | undefined, questions = 20, mode: ResultLog['mode'] = 'unseen'): ResultLog => ({
  id: 'a',
  date: '2027-01-04',
  bank: 'atplq',
  subject: '050',
  topics: ['050-01'],
  mode,
  questions,
  pct,
  source: 'manual',
});

describe('jokes on results', () => {
  it('knows a strike, a spare and a gutter ball', () => {
    expect(gagFor([log(100)], 0)?.id).toBe('strike');
    expect(gagFor([log(100, 12, 'wrong')], 0)?.id).toBe('spare');
    expect(gagFor([log(0)], 0)?.id).toBe('gutter');
  });
  it('finds a number in the score first, then in the questions', () => {
    expect(gagFor([log(67)], 0)).toMatchObject({ id: 'score-67', seesaw: true });
    expect(gagFor([log(80, 42)], 0)?.id).toBe('count-42');
    expect(gagFor([log(undefined, 69)], 0)?.id).toBe('count-69');
  });
  it('stays quiet for ordinary, tiny and preview results', () => {
    expect(gagFor([log(83)], 0)).toBeNull();
    expect(gagFor([log(100, 2)], 0)).toBeNull();
    expect(gagFor([log(100, 20, 'preview')], 0)).toBeNull();
    expect(gagFor([], 0)).toBeNull();
  });
  it('shows one joke for several results, and 9000 questions only once', () => {
    expect(gagFor([log(69), log(100)], 0)?.id).toBe('strike');
    expect(gagFor([log(83)], 8990)?.id).toBe('over-9000');
    expect(gagFor([log(83)], 9001)).toBeNull();
  });
});
