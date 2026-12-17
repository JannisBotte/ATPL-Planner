import { useMemo } from 'react';
import { fmtDate, today } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import { courseForecast, PACE_DAYS, type CourseRow } from '../../engine/insights';
import type { Model } from '../../engine/model';
import { usePlanner } from '../hooks';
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
        needs <b>{perDay(r.needed)}</b>/day · you do <b>{perDay(r.pace)}</b>/day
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

/** Will you see every ATPLQ question before the mock weeks? Subject by subject, at your pace of the last two weeks. */
export default function CourseCard({ model }: { model: Model }) {
  const s = usePlanner();
  const t = today();
  const f = useMemo(() => courseForecast(s, t, model), [s, t, model]);
  if (!f) return null;
  const active = f.rows
    .filter((r) => r.status === 'onTrack' || r.status === 'behind')
    .sort((a, b) => (a.status === b.status ? b.left - a.left : a.status === 'behind' ? -1 : 1));
  const done = f.rows.filter((r) => r.status === 'done');
  const later = f.rows.filter((r) => r.status === 'later');
  const on = active.filter((r) => r.status === 'onTrack').length;
  return (
    <section className="card course" aria-labelledby="course-h">
      <div className="shd">
        <h2 id="course-h">On course for the mock weeks?</h2>
        <span className="sm mut">
          {active.length ? `${on} of ${active.length} on track · ` : ''}
          {f.days} study days to {fmtDate(f.deadline)}
        </span>
      </div>
      <p className="sm mut">
        Every ATPLQ question seen before the mock weeks start: what each subject needs per study day, against the new questions you did per
        study day in the last {PACE_DAYS} days. The plan already moves the subjects that are behind up.
      </p>
      {active.length > 0 && (
        <ul className="cf-list">
          {active.map((r) => (
            <PaceRow key={r.subject} r={r} deadline={f.deadline} />
          ))}
        </ul>
      )}
      {(done.length > 0 || later.length > 0) && (
        <p className="sm mut cf-rest">
          {done.length > 0 && <>All seen: {done.map((r) => SUBJECT[r.subject].short).join(', ')}. </>}
          {later.length > 0 && <>Start later: {later.map((r) => SUBJECT[r.subject].short).join(', ')}.</>}
        </p>
      )}
    </section>
  );
}
