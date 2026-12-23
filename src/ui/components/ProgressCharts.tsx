import { useMemo, useState } from 'react';
import { fmtDate, fmtMinutes, today } from '../../domain/dates';
import { PASS_MARK, SAFE_MARK } from '../../domain/syllabus';
import type { PlannerState } from '../../domain/types';
import { weeklyFigures } from '../../engine/progressCharts';

const status = (v: number | null) => (v == null ? '' : v < PASS_MARK ? 'bad' : v >= SAFE_MARK ? 'ok' : 'warn');

/** The last 12 weeks: questions per week as columns, and beside them, on its own scale, the week's score. */
export default function ProgressCharts({ state }: { state: PlannerState }) {
  const weeks = useMemo(() => weeklyFigures(state.logs, today(), 12), [state.logs]);
  const [table, setTable] = useState(false);
  const top = Math.max(10, ...weeks.map((w) => w.questions));
  const scored = weeks.filter((w) => w.pct != null);
  const lo = Math.max(0, Math.min(60, ...scored.map((w) => w.pct!)) - 5);
  const y = (v: number) => 100 - ((v - lo) / (100 - lo)) * 100;
  const n = weeks.length;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const line = weeks
    .map((w, i) => (w.pct == null ? null : `${x(i).toFixed(2)},${y(w.pct).toFixed(2)}`))
    .filter(Boolean)
    .join(' ');
  const label = (start: string) => fmtDate(start, { day: 'numeric', month: 'short' });
  const total = weeks.reduce((a, w) => a + w.questions, 0);
  if (!total)
    return (
      <section className="card pc" id="glance">
        <h2>Your last 12 weeks</h2>
        <p className="sm mut">No results in the last 12 weeks yet: the charts fill as you save results.</p>
      </section>
    );
  const best = weeks.reduce((a, w, i) => (w.questions >= weeks[a].questions ? i : a), 0);
  const lastScored = weeks.reduce((a, w, i) => (w.pct != null ? i : a), -1);
  const axis = (
    <div className="pc-xlabels sm mut" aria-hidden="true">
      {weeks.map((w, i) => (
        <span key={w.start}>{i === n - 1 ? 'This week' : i % 4 === 0 ? label(w.start) : ''}</span>
      ))}
    </div>
  );
  return (
    <section className="card pc" id="glance">
      <div className="shd">
        <h2>Your last 12 weeks</h2>
        <span className="sm mut">{total.toLocaleString('en-GB')} questions</span>
      </div>
      <div className="pc-grid">
        <div>
          <h3 className="pc-h">Questions per week</h3>
          <div className="pc-cols" role="img" aria-label={`Questions per week over the last 12 weeks, ${total} in all`}>
            {weeks.map((w, i) => (
              <span
                key={w.start}
                className={`pc-col${i === n - 1 ? ' now' : ''}`}
                data-tip={`Week of ${label(w.start)}: ${w.questions} questions${w.minutes ? `, ${fmtMinutes(w.minutes)}` : ''}${w.pct != null ? `, ${w.pct} %` : ''}`}
              >
                {/* a figure on the best week and on this one; the others on hover and in the table */}
                {w.questions > 0 && (i === best || i === n - 1) && <b>{w.questions}</b>}
                <i className={w.questions ? '' : 'none'} style={{ height: `${(w.questions / top) * 82}%` }} />
              </span>
            ))}
          </div>
          {axis}
        </div>
        <div>
          <h3 className="pc-h">Score per week</h3>
          <div className="pc-score" role="img" aria-label="Score per week over the last 12 weeks">
            <span className="pc-pass" style={{ top: `${y(PASS_MARK)}%` }}>
              <span className="sm mut">pass {PASS_MARK} %</span>
            </span>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {scored.length > 1 && <polyline points={line} vectorEffect="non-scaling-stroke" />}
            </svg>
            {weeks.map((w, i) =>
              w.pct == null ? null : (
                <span
                  key={w.start}
                  className={`pc-pt ${status(w.pct)}`}
                  style={{ left: `${x(i)}%`, top: `${y(w.pct)}%` }}
                  data-tip={`Week of ${label(w.start)}: ${w.pct} % on ${w.questions} questions`}
                >
                  {i === lastScored && <b>{w.pct} %</b>}
                </span>
              ),
            )}
          </div>
          {axis}
        </div>
      </div>
      <button type="button" className="link sm" aria-expanded={table} onClick={() => setTable(!table)}>
        {table ? 'Hide the table' : 'Show as a table'}
      </button>
      {table && (
        <table className="pc-table sm">
          <thead>
            <tr>
              <th>Week of</th>
              <th className="r">Questions</th>
              <th className="r">Time</th>
              <th className="r">Score</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.start}>
                <td>{label(w.start)}</td>
                <td className="r">{w.questions}</td>
                <td className="r">{w.minutes ? fmtMinutes(w.minutes) : '–'}</td>
                <td className={`r ${status(w.pct)}`}>{w.pct == null ? '–' : `${w.pct} %`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
