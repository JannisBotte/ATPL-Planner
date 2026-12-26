import { Fragment, useMemo } from 'react';
import { fmtMinutes } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import { daySummary } from '../../engine/insights';
import { usePlanner } from '../hooks';
import { scoreClass } from './SyncPrompt';
import { Delta } from './WeekCard';

const USUAL = 'Against your usual study day (last two weeks)';

/**
 * Today so far: questions, score and time, against your usual study day, and the subjects you did. While sets are
 * still open (`running`) fewer questions than usual is no news, so only more is shown.
 */
export default function DayCard({ date, running = false }: { date: string; running?: boolean }) {
  const s = usePlanner();
  const d = useMemo(() => daySummary(s, date), [s, date]);
  if (!d.questions) return null;
  const u = d.usual;
  return (
    <section className="card week day-card" aria-label="Today">
      <div className="shd">
        <h2>Today</h2>
        {u.days > 0 && (
          <span className="sm mut">
            usual day: {u.questions} questions{u.avg != null ? ` at ${u.avg} %` : ''}
          </span>
        )}
      </div>
      <dl className="week-figs three">
        <div className="wf qs">
          <dt>Questions</dt>
          <dd>
            <b>{d.questions}</b>{' '}
            {u.days > 0 && (!running || d.questions > u.questions) && <Delta now={d.questions} before={u.questions} title={USUAL} />}
          </dd>
        </div>
        <div className="wf score">
          <dt>Score</dt>
          <dd>
            <b>{d.avg != null ? `${d.avg} %` : '–'}</b>{' '}
            {d.avg != null && u.avg != null && <Delta now={d.avg} before={u.avg} unit=" %" title={USUAL} />}
          </dd>
        </div>
        <div className="wf days">
          <dt>Time</dt>
          <dd>
            <b>
              {d.minutesEstimated ? '≈ ' : ''}
              {fmtMinutes(d.minutes)}
            </b>
          </dd>
        </div>
      </dl>
      <p className="sm mut day-subjects">
        {d.bySubject.map((x, i) => (
          <Fragment key={x.subject}>
            <span className="nw">
              <b>{SUBJECT[x.subject].short}</b> {x.questions}
              {x.avg != null && (
                <>
                  {' '}
                  at <b className={scoreClass(x.avg)}>{x.avg}&nbsp;%</b>
                </>
              )}
              {i < d.bySubject.length - 1 && ' ·'}
            </span>{' '}
          </Fragment>
        ))}
      </p>
    </section>
  );
}
