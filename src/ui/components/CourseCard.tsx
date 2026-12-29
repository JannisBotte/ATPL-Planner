import { useMemo, useState } from 'react';
import { fmtDate, today } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import { courseForecast, PACE_DAYS, type CourseRow } from '../../engine/insights';
import type { Model } from '../../engine/model';
import { usePlanner } from '../hooks';
import type { SubjectCode } from '../../domain/types';
import { subjectGroup } from '../labels';

const perDay = (v: number) => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10);

/** One subject: questions seen, needed against your pace per study day, on track or behind. */
export function PaceRow({ r, deadline }: { r: CourseRow; deadline: string }) {
  const share = r.total ? r.seen / r.total : 0;
  return (
    <li className={`cf-row ${r.status}`}>
      <b data-sg={subjectGroup(r.subject)} title={SUBJECT[r.subject].name}>
        {SUBJECT[r.subject].short}
      </b>
      <span className="cf-bar" aria-hidden="true">
        <i style={{ width: `${Math.min(100, share * 100)}%` }} />
      </span>
      <span className="cf-pace sm">
        {perDay(r.pace) ? (
          <>
            you do <b>{perDay(r.pace)}</b> a day
          </>
        ) : (
          'none lately'
        )}{' '}
        · <b>{perDay(r.needed)}</b> a day needed
      </span>
      <span className="cf-end sm">
        <span className={`chip-s ${r.status}`}>{r.status === 'onTrack' ? 'On track' : 'Behind'}</span>{' '}
        <span className="mut">
          {r.finish ? `all seen by ${fmtDate(r.finish)}` : r.pace > 0 ? `not by ${fmtDate(deadline)}` : 'no pace yet'}
        </span>
      </span>
    </li>
  );
}

/**
 * Will you see every ATPLQ question before the mock weeks? One column per subject: filled as far as you have seen it,
 * lighter as far as your last two weeks would carry it. A tap says it in figures.
 */
export default function CourseCard({ model }: { model: Model }) {
  const s = usePlanner();
  const t = today();
  const f = useMemo(() => courseForecast(s, t, model), [s, t, model]);
  const [picked, setPicked] = useState<SubjectCode | null>(null);
  if (!f) return null;
  const active = f.rows.filter((r) => r.status === 'onTrack' || r.status === 'behind');
  const on = active.filter((r) => r.status === 'onTrack').length;
  // the one furthest behind, until you pick another
  const first = [...active].sort((a, b) => b.needed - b.pace - (a.needed - a.pace))[0];
  const row = f.rows.find((r) => r.subject === picked) ?? first ?? f.rows[0];
  const seen = (r: CourseRow) => (r.total ? Math.min(1, r.seen / r.total) : 0);
  const by = (r: CourseRow) => (r.total ? Math.min(1, (r.seen + r.pace * f.days) / r.total) : 0);
  const p = (v: number) => `${Math.round(v * 100)} %`;
  return (
    <section className="card course" aria-labelledby="course-h">
      <div className="shd">
        <h2 id="course-h">On course for the mock weeks?</h2>
        <span className="sm mut">
          {active.length ? `${on} of ${active.length} on track · ` : ''}
          {f.days} study days to {fmtDate(f.deadline)}
        </span>
      </div>
      <p className="course-key sm mut">
        <span>
          <i /> questions seen
        </span>
        <span>
          <i className="ahead" /> by then, at the pace of your last {PACE_DAYS} days
        </span>
      </p>
      <div className="course-cols">
        {f.rows.map((r) => (
          <button
            key={r.subject}
            type="button"
            className={`course-col ${r.status}`}
            aria-pressed={r === row}
            aria-label={`${SUBJECT[r.subject].name}: ${p(seen(r))} seen, ${p(by(r))} by ${fmtDate(f.deadline)}`}
            onClick={() => setPicked(r.subject)}
          >
            <span className="course-track">
              <i className="ahead" style={{ height: `${by(r) * 100}%` }} />
              <i style={{ height: `${seen(r) * 100}%` }} />
            </span>
            <b>{SUBJECT[r.subject].short}</b>
          </button>
        ))}
      </div>
      {row && (
        <p className="course-say sm" aria-live="polite">
          <b data-sg={subjectGroup(row.subject)}>{SUBJECT[row.subject].name}</b>{' '}
          {row.status === 'done' ? (
            'All questions seen.'
          ) : row.status === 'later' ? (
            'Starts later: nothing to catch up yet.'
          ) : row.status === 'unknown' ? (
            'The number of questions in the bank is not known yet.'
          ) : (
            <>
              <span className={`chip-s ${row.status}`}>{row.status === 'onTrack' ? 'On track' : 'Behind'}</span>{' '}
              {perDay(row.pace) ? (
                <>
                  You do about <b>{perDay(row.pace)}</b> new questions a study day.
                </>
              ) : (
                'No new ATPLQ questions in the last two weeks.'
              )}{' '}
              <b>{perDay(row.needed)}</b> a day would show you all of them in time.
              {row.finish && ` At your pace that is on ${fmtDate(row.finish)}.`}
            </>
          )}
          {active.some((r) => r.status === 'behind') && (
            <span className="mut"> The plan already favours the subjects that are behind.</span>
          )}
        </p>
      )}
    </section>
  );
}
