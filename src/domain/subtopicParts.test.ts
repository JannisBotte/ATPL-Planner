import { describe, expect, it } from 'vitest';
import { partsWithSubtopics } from './subtopicParts';

const log = { subject: '010' as const, questions: 12, correct: 9, topics: ['010-05', '010-06'] };

describe('scores per subtopic typed in for a result', () => {
  it('splits a topic the bank reported into the subtopics typed in, the rest staying on the topic', () => {
    const parts = [
      { id: '010-05', questions: 9, correct: 6 },
      { id: '010-06', questions: 3, correct: 3 },
    ];
    expect(partsWithSubtopics({ ...log, parts }, [{ id: '010-05-01', questions: 4, correct: 2 }])).toEqual([
      { id: '010-05', questions: 5, correct: 4 },
      { id: '010-05-01', questions: 4, correct: 2 },
      { id: '010-06', questions: 3, correct: 3 },
    ]);
    expect(
      partsWithSubtopics({ ...log, parts }, [
        { id: '010-05-01', questions: 4, correct: 2 },
        { id: '010-05-02', questions: 5, correct: 4 },
      ]),
    ).toEqual([
      { id: '010-05-01', questions: 4, correct: 2 },
      { id: '010-05-02', questions: 5, correct: 4 },
      { id: '010-06', questions: 3, correct: 3 },
    ]);
  });

  it('typed in again, replaces the subtopics it had', () => {
    const parts = [
      { id: '010-05-01', questions: 4, correct: 2 },
      { id: '010-05-02', questions: 5, correct: 4 },
    ];
    expect(
      partsWithSubtopics({ ...log, questions: 9, correct: 6, topics: ['010-05'], parts }, [{ id: '010-05-02', questions: 9, correct: 6 }]),
    ).toEqual([{ id: '010-05-02', questions: 9, correct: 6 }]);
  });

  it('a result on one topic: its figures are the topic’s', () => {
    expect(partsWithSubtopics({ ...log, topics: ['010-05'] }, [{ id: '010-05-02', questions: 7, correct: 6 }])).toEqual([
      { id: '010-05', questions: 5, correct: 3 },
      { id: '010-05-02', questions: 7, correct: 6 },
    ]);
  });

  it('several topics without figures per topic: the subtopics have to add up to the result', () => {
    const r = partsWithSubtopics(log, [{ id: '010-05-01', questions: 4, correct: 2 }]);
    expect(r).toHaveProperty('error');
    expect(
      partsWithSubtopics(log, [
        { id: '010-05-01', questions: 9, correct: 6 },
        { id: '010-06-02', questions: 3, correct: 3 },
      ]),
    ).toEqual([
      { id: '010-05-01', questions: 9, correct: 6 },
      { id: '010-06-02', questions: 3, correct: 3 },
    ]);
  });

  it('says what does not fit', () => {
    const one = { ...log, topics: ['010-05'] };
    expect(partsWithSubtopics(one, [{ id: '010-05-01', questions: 4, correct: 5 }])).toEqual({
      error: '010-05-01: more correct than questions.',
    });
    expect(partsWithSubtopics(one, [{ id: '010-05-01', questions: 20, correct: 5 }])).toHaveProperty('error');
    expect(partsWithSubtopics(one, [{ id: '050-01-01', questions: 2, correct: 1 }])).toEqual({
      error: '050-01-01 is not in this subject.',
    });
    expect(partsWithSubtopics(one, [{ id: '010-06-02', questions: 2, correct: 1 }])).toEqual({
      error: '010-06 is not part of this result.',
    });
  });
});
