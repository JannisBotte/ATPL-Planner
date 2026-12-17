import { useMemo } from 'react';
import { fmtDate, today } from '../../domain/dates';
import { weekSummary } from '../../engine/insights';
import { usePlanner } from '../hooks';

/** Up or down against the week before, in a few characters. */
export function Delta({
  now,
  before,
  unit = '',
  fmt = String,
}: {
  now: number;
  before: number;
  unit?: string;
  fmt?: (n: number) => string;
}) {
  const d = now - before;
  if (!before || !d) return null;
  return (
    <span className={`delta ${d > 0 ? 'up' : 'down'}`} title="Against the same days last week">
      {d > 0 ? '▲' : '▼'} {fmt(Math.abs(d))}
      {unit}
    </span>
  );
}

/** This week so far: sets done of those planned, questions, score, study days and the streak, against last week. */
export default function WeekCard({ compact = false }: { compact?: boolean }) {
  const s = usePlanner();
  const w = useMemo(() => weekSummary(s, today()), [s]);
  if (!w.questions && !w.prev.questions && !w.planned) return null;
  return (
    <section className={`card week${compact ? ' compact' : ''}`} aria-label="This week">
      <div className="shd">
        <h2>This week</h2>
        <span className="sm mut">
          {w.streak >= 2 ? (
            <>
              <b className="streak">{w.streak} days</b> in a row
            </>
          ) : (
            `${fmtDate(w.from)}${w.to !== w.from ? ` – ${fmtDate(w.to)}` : ''}`
          )}
        </span>
      </div>
      <dl className="week-figs">
        <div className="wf sets">
          <dt>Sets done</dt>
          <dd>
            <b>
              {w.done} / {w.planned}
            </b>
            <div className="progress" aria-hidden="true">
              <i style={{ width: `${w.planned ? (w.done / w.planned) * 100 : 0}%` }} />
            </div>
          </dd>
        </div>
        <div className="wf qs">
          <dt>Questions</dt>
          <dd>
            <b>{w.questions}</b> <Delta now={w.questions} before={w.prev.questions} />
          </dd>
        </div>
        <div className="wf score">
          <dt>Score</dt>
          <dd>
            <b>{w.avg != null ? `${w.avg} %` : '–'}</b>{' '}
            {w.avg != null && w.prev.avg != null && <Delta now={w.avg} before={w.prev.avg} unit=" %" />}
          </dd>
        </div>
        <div className="wf days">
          <dt>Study days</dt>
          <dd>
            <b>{w.studyDays}</b> <Delta now={w.studyDays} before={w.prev.studyDays} />
          </dd>
        </div>
      </dl>
      {!compact && w.prev.questions > 0 && (
        <p className="sm mut">
          Same days last week: {w.prev.questions} questions{w.prev.avg != null ? ` at ${w.prev.avg} %` : ''} on {w.prev.studyDays} days
          {w.prev.planned ? `, ${w.prev.done} of ${w.prev.planned} sets done` : ''}.
        </p>
      )}
    </section>
  );
}
