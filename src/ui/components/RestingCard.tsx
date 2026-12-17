import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate, fmtMinutes } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import type { DayPlan } from '../../domain/types';
import { RESTING_DAYS, restingSubjects } from '../../engine/insights';
import { usePlanner } from '../hooks';
import { subjectGroup } from '../labels';

/** Finished subjects left alone for two weeks or more, each with a short review to do if time allows. "Not today" hides it until tomorrow. */
export default function RestingCard({ plan }: { plan: DayPlan }) {
  const s = usePlanner();
  const key = 'atplPlanner.restingHidden';
  const [hidden, setHidden] = useState(() => localStorage.getItem(key));
  const list = useMemo(
    () =>
      restingSubjects(
        s,
        plan.date,
        plan.tasks.map((t) => t.subject),
      ).slice(0, 3),
    [s, plan],
  );
  // a rest day stays one
  if (!list.length || hidden === plan.date || s.settings.restDays.includes(plan.date)) return null;
  return (
    <section className="card resting">
      <div className="resting-head">
        <h2>Resting a while</h2>
        <button
          type="button"
          className="ghost sm"
          onClick={() => {
            localStorage.setItem(key, plan.date);
            setHidden(plan.date);
          }}
        >
          Not today
        </button>
      </div>
      <p className="sm mut">
        Finished subjects you have not practised for {RESTING_DAYS} days or more. A short review keeps them fresh for the exam, if you have
        time left today.
      </p>
      {list.map((r) => (
        <details key={r.subject} className="resting-item">
          <summary>
            <b data-sg={subjectGroup(r.subject)}>{SUBJECT[r.subject].short}</b> <span>{r.days} days</span>
            <span className="mut sm">
              {' '}
              · last {fmtDate(r.last)} · {r.set.questions} questions, about {fmtMinutes(r.set.minutes)}
            </span>
          </summary>
          <ol className="steps">
            {r.set.steps.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ol>
          <Link to="/add" className="sm">
            Enter the result
          </Link>
        </details>
      ))}
    </section>
  );
}
