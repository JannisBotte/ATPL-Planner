import { describe, expect, it } from 'vitest';
import { attemptsFromFreetas, questionIndex, statsFromFreetas } from './freetasStore';

// made-up records in the shape FreeTAS keeps them
const bank = [
  { id: 'a1', subjectId: '050', topicName: 'Meteorology', subtopicName: 'Wind shear' },
  { id: 'a2', subjectId: '050', topicName: 'Meteorology', subtopicName: 'Wind shear' },
  { id: 'b1', subjectId: '010', subjectName: 'Air Law', reference: '010.02' },
  { id: 'c1', subjectId: '050' },
];
const t0 = Date.UTC(2027, 0, 5, 7, 0);

describe('FreeTAS quiz history', () => {
  const index = questionIndex(bank);

  it('looks up subject and topic of each question', () => {
    expect(index.get('b1')).toMatchObject({ subject: '010', topic: '010-02' });
    expect(index.get('c1')).toEqual({ subject: '050' });
  });

  it('takes the time of the last answer, skips deleted, excluded and preview quizzes', () => {
    const list = [
      {
        id: 'quiz-1',
        date: '2027-01-05T06:00:00Z',
        mode: 'subject_quiz',
        subjectIds: ['050'],
        totalQuestions: 3,
        correctCount: 2,
        timeSpentSeconds: 300,
        questionDetails: [
          { questionId: 'a1', userAnswer: 'A', isCorrect: true, answeredAt: t0 },
          { questionId: 'a2', userAnswer: 'B', isCorrect: false, answeredAt: t0 + 60_000 },
          { questionId: 'c1', userAnswer: null, isSkipped: true },
        ],
      },
      { id: 'quiz-2', date: '2027-01-05T08:00:00Z', mode: 'study_guide', subjectIds: ['050'], totalQuestions: 10 },
      { id: 'quiz-3', date: '2027-01-05T09:00:00Z', subjectIds: ['050'], totalQuestions: 10, excludeFromStats: true },
      { id: 'quiz-4', date: '2027-01-05T10:00:00Z', subjectIds: ['050'], totalQuestions: 10 },
    ];
    const out = attemptsFromFreetas(list, new Set(['quiz-4']), index);
    expect(out).toEqual([
      {
        id: 'quiz-1',
        at: new Date(t0 + 60_000).toISOString(),
        subject: '050',
        questions: 2,
        correct: 1,
        topics: ['050-09'],
        subtopics: ['050-09-03'],
        kind: 'practice',
        name: undefined,
        minutes: 5,
      },
    ]);
  });

  it('splits a mixed test by subject, and uses the totals when the questions are not known', () => {
    const mixed = {
      id: 'pt',
      date: '2027-01-05T10:00:00Z',
      mode: 'exam_simulation',
      progressTest: 3,
      subjectIds: ['050', '010'],
      questionDetails: [
        { questionId: 'a1', userAnswer: 'A', isCorrect: true },
        { questionId: 'b1', userAnswer: 'C', isCorrect: true },
        { questionId: 'b1x', userAnswer: 'C', isCorrect: false },
      ],
    };
    const out = attemptsFromFreetas([mixed], new Set(), index);
    expect(out.map((a) => [a.id, a.subject, a.questions, a.kind, a.name])).toEqual([
      ['pt:050', '050', 1, 'exam', 'Progress test 3'],
      ['pt:010', '010', 1, 'exam', 'Progress test 3'],
    ]);
    // without the questions: one subject from the totals, a mixed one left out
    const plain = { id: 'p', date: '2027-01-05T10:00:00Z', subjectIds: [50], totalQuestions: 20, correctCount: 15, skippedCount: 2 };
    expect(attemptsFromFreetas([plain, mixed])).toEqual([expect.objectContaining({ id: 'p', subject: '050', questions: 18, correct: 15 })]);
  });

  it('counts figures per topic from the answered questions', () => {
    const rows = statsFromFreetas({ a1: { timesAnswered: 2, isLastCorrect: true }, a2: { timesAnswered: 1, isLastCorrect: false } }, index);
    const ws = rows.find((r) => r.id.startsWith('050-') && r.id.split('-').length === 3);
    expect(ws).toMatchObject({ total: 2, seen: 2, correctPct: 50, wrongOpen: 1 });
  });
});

describe('FreeTAS question counts', () => {
  it('counts like its topic filter: pool place first, per PT, without switched-off or deleted questions', () => {
    const qs = [
      // the pool puts it in 021 07, whatever the old topic code says
      {
        id: 'p1',
        subjectId: 'AFS',
        topicCode: '021 06',
        subtopicCode: '021 06 01',
        poolPath: ['021', '021 07', '021 07 01'],
        progressTest: 'PT5',
      },
      { id: 'p2', subjectId: 'AFS', topicCode: '021 07', progressTest: 'PT5', additionalProgressTests: ['PT6'] },
      { id: 'p3', subjectId: 'AFS', topicCode: '021 07', progressTest: 'PT5', inactive: true },
      { id: 'p4', subjectId: 'AFS', topicCode: '021 07', progressTest: 'PT5' },
      { id: 'p5', subjectId: 'AFS', topicCode: '021.07', progressTest: 3 },
    ];
    const idx = questionIndex(qs, new Set(['p4']));
    expect(idx.get('p1')).toMatchObject({ topic: '021-07', subtopic: '021-07-01', pts: ['PT5'] });
    expect(idx.get('p4')).toMatchObject({ topic: '021-07', inactive: true });
    const rows = statsFromFreetas({ p2: { timesAnswered: 1, isLastCorrect: true } }, idx);
    expect(rows.find((r) => r.id === '021-07')).toMatchObject({ total: 3, seen: 1, pts: { PT5: 2, PT6: 1, PT3: 1 } });
  });
});

describe('FreeTAS short names and codes', () => {
  it('knows its subject abbreviations and topic codes', () => {
    const idx = questionIndex([{ id: 'x', subjectId: 'POF', topicCode: '081 04', topicName: 'Stability' }]);
    expect(idx.get('x')).toMatchObject({ subject: '081', topic: '081-04' });
    const out = attemptsFromFreetas([{ id: 'q', date: '2027-01-05T10:00:00Z', subjectIds: ['MET'], totalQuestions: 5, correctCount: 4 }]);
    expect(out[0]).toMatchObject({ subject: '050', questions: 5, correct: 4 });
  });
});
