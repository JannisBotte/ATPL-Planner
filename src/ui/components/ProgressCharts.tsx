import { useMemo, useState } from 'react';
import { fmtDate, fmtMinutes, today } from '../../domain/dates';
import { PASS_MARK, SAFE_MARK, SUBJECTS } from '../../domain/syllabus';
import type { PlannerState } from '../../domain/types';
import type { Model } from '../../engine/model';
import { weeklyFigures } from '../../engine/progressCharts';
import { subjectGroup } from '../labels';

const status = (v: number | null) => (v == null ? '' : v < PASS_MARK ? 'bad' : v >= SAFE_MARK ? 'ok' : 'warn');

/** Each subject on one line: the share of its ATPLQ questions seen as a bar, your score as a dot, the pass marks as lines. */
function SubjectBars({ model, onOpen }: { model: Model; onOpen: (code: (typeof SUBJECTS)[number]['code']) => void }) {
  // subjects without a question or a score fold into one line, so the ones you work on stand out
  const [all, setAll] = useState(false);
  const started = SUBJECTS.filter((x) => model.subjects[x.code].seen > 0 || model.subjects[x.code].score != null);
  const rest = SUBJECTS.filter((x) => !started.includes(x));
  const folds = started.length > 0 && rest.length > 1;
  const shown = folds && !all ? started : SUBJECTS;
  return (
    <div className="pc-subjects">
      <div className="pc-legend sm mut" aria-hidden="true">
        <span>
          <i className="pc-key-bar" /> seen
        </span>
        <span>
          <i className="pc-key-dot" /> score
        </span>
        <span>
          <i className="pc-key-line" /> pass {PASS_MARK} % · safe {SAFE_MARK} %
        </span>
      </div>
      <ul className="pc-rows">
        {shown.map((x) => {
          const sm = model.subjects[x.code];
          const seen = Math.round((sm.seen / Math.max(1, sm.total)) * 100);
          const score = sm.score == null ? null : Math.round(sm.score);
          const tip = `${x.code} ${x.name}: ${Math.round(sm.seen)} of ${sm.total} questions seen (${seen} %)${score != null ? `, score ${score} %` : ', no score yet'}`;
          return (
            <li key={x.code}>
              <button type="button" className="pc-row" data-tip={tip} aria-label={tip} onClick={() => onOpen(x.code)}>
                <b className="pc-name" data-sg={subjectGroup(x.code)}>
                  {x.short}
                </b>
                <span className="pc-track">
                  <i className="pc-bar" style={{ width: `${seen}%` }} />
                  <i className="pc-mark" style={{ left: `${PASS_MARK}%` }} />
                  <i className="pc-mark safe" style={{ left: `${SAFE_MARK}%` }} />
                  {score != null && <i className={`pc-dot ${status(score)}`} style={{ left: `${score}%` }} />}
                </span>
                <span className="pc-val sm">
                  <span className="mut">{seen} %</span> · <b className={status(score)}>{score == null ? '–' : `${score} %`}</b>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="pc-axis sm mut" aria-hidden="true">
        <span>0</span>
        <span>50</span>
        <span>100 %</span>
      </div>
      {folds && (
        <p className="pc-rest sm mut">
          {!all && (
            <>
              {rest.length} not started: {rest.map((x) => x.short).join(', ')}.{' '}
            </>
          )}
          <button type="button" className="link" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Only started subjects' : 'Show all'}
          </button>
        </p>
      )}
    </div>
  );
}

/** The last 12 weeks: questions per week as bars, and below, on its own scale, the week's score. */
function Weeks({ state }: { state: PlannerState }) {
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
  if (!total) return <p className="sm mut">No results in the last 12 weeks yet: the charts fill as you save results.</p>;
  return (
    <div className="pc-weeks">
      <h3 className="pc-h">Questions per week</h3>
      <div className="pc-cols" role="img" aria-label={`Questions per week over the last 12 weeks, ${total} in all`}>
        {weeks.map((w, i) => (
          <span
            key={w.start}
            className={`pc-col${i === n - 1 ? ' now' : ''}`}
            data-tip={`Week of ${label(w.start)}: ${w.questions} questions${w.minutes ? `, ${fmtMinutes(w.minutes)}` : ''}${w.pct != null ? `, ${w.pct} %` : ''}`}
          >
            <i style={{ height: `${(w.questions / top) * 100}%` }} />
          </span>
        ))}
        <span className="pc-top sm mut">{top}</span>
      </div>
      <h3 className="pc-h">Score per week</h3>
      <div className="pc-score" role="img" aria-label="Score per week over the last 12 weeks">
        <span className="pc-pass" style={{ top: `${y(PASS_MARK)}%` }}>
          <span className="sm mut">{PASS_MARK} %</span>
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
            />
          ),
        )}
      </div>
      <div className="pc-xlabels sm mut" aria-hidden="true">
        {weeks.map((w, i) => (
          <span key={w.start}>{i % 3 === 0 || i === n - 1 ? (i === n - 1 ? 'This wk' : label(w.start)) : ''}</span>
        ))}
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
    </div>
  );
}

/** At a glance: where each subject stands, and how the last weeks went. */
export default function ProgressCharts({
  state,
  model,
  onOpen,
}: {
  state: PlannerState;
  model: Model;
  onOpen: (code: (typeof SUBJECTS)[number]['code']) => void;
}) {
  return (
    <section className="card pc" id="glance">
      <h2>At a glance</h2>
      <div className="pc-grid">
        <div>
          <h3 className="pc-h">Each subject: questions seen and score</h3>
          <SubjectBars model={model} onOpen={onOpen} />
        </div>
        <div>
          <Weeks state={state} />
        </div>
      </div>
    </section>
  );
}
