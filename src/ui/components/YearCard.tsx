import { useMemo } from 'react';
import { fmtDate, fmtMinutes, today } from '../../domain/dates';
import { reviewYear } from '../../domain/season';
import { SUBJECT } from '../../domain/syllabus';
import { yearReview } from '../../engine/insights';
import { usePlanner } from '../hooks';
import { scoreClass } from './SyncPrompt';

/** From mid-December to 6 January: the year in the planner, in a few figures. */
export default function YearCard() {
  const s = usePlanner();
  const year = reviewYear(today());
  const y = useMemo(() => (year == null ? null : yearReview(s, year)), [s, year]);
  if (!y) return null;
  const n = (x: number) => x.toLocaleString('en-GB');
  return (
    <section className="card week year" aria-label={`Your ${y.year}`}>
      <div className="shd">
        <h2>Your {y.year}</h2>
        <span className="sm mut">since {fmtDate(y.from, { day: 'numeric', month: 'long' })}</span>
      </div>
      <dl className="week-figs">
        <div className="wf qs">
          <dt>Questions</dt>
          <dd>
            <b>{n(y.questions)}</b>
          </dd>
        </div>
        <div className="wf sets">
          <dt>Study time</dt>
          <dd>
            <b className="nw">{fmtMinutes(y.minutes)}</b>
          </dd>
        </div>
        <div className="wf days">
          <dt>Study days</dt>
          <dd>
            <b>{y.studyDays}</b>
          </dd>
        </div>
        <div className="wf score">
          <dt>Longest run</dt>
          <dd>
            <b>
              {y.longestStreak} {y.longestStreak === 1 ? 'day' : 'days'}
            </b>
          </dd>
        </div>
      </dl>
      <p className="sm year-lines">
        {y.avg != null && (
          <>
            Average score <b className={scoreClass(y.avg)}>{y.avg} %</b>.{' '}
          </>
        )}
        {y.topSubject && (
          <>
            Most practised: <b>{SUBJECT[y.topSubject.subject].name}</b>, {n(y.topSubject.questions)} questions.{' '}
          </>
        )}
        {y.bestDay && (
          <>
            Biggest day: <b className="nw">{fmtDate(y.bestDay.date, { weekday: 'short', day: 'numeric', month: 'short' })}</b>,{' '}
            {n(y.bestDay.questions)} questions.
          </>
        )}
      </p>
    </section>
  );
}
