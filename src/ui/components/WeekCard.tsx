import { useMemo } from 'react';
import { fmtDate, fmtMinutes, today } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import { goalProgress, weekSummary, type GoalProgress } from '../../engine/insights';
import { phaseOf } from '../../engine/phases';
import type { OpenSet } from '../../engine/openSets';
import { usePlanner } from '../hooks';
import Debrief from './Debrief';
import WeekReview from './WeekReview';

/** Up or down against the week before, in a few characters. */
export function Delta({
  now,
  before,
  unit = '',
  fmt = String,
  title = 'Against the same days last week',
}: {
  now: number;
  before: number;
  unit?: string;
  fmt?: (n: number) => string;
  title?: string;
}) {
  const d = now - before;
  if (!before || !d) return null;
  return (
    <span className={`delta ${d > 0 ? 'up' : 'down'}`} title={title}>
      {d > 0 ? '▲' : '▼'} {fmt(Math.abs(d))}
      {unit}
    </span>
  );
}

const amount = (g: GoalProgress, n: number) => (g.kind === 'minutes' ? fmtMinutes(n) : `${n.toLocaleString('en-GB')} questions`);

/** The week's own goal: how far, and what is left per day. */
function Goal({ g }: { g: GoalProgress }) {
  const reached = g.left === 0;
  const state = reached ? 'reached' : g.onPace ? 'on' : 'behind';
  return (
    <div className={`week-goal ${state}`}>
      <p className="sm">
        <b>{reached ? 'Goal reached' : 'Goal'}</b>:{' '}
        <span className="nw">{g.kind === 'minutes' ? fmtMinutes(g.done) : g.done.toLocaleString('en-GB')}</span> of{' '}
        <span className="nw">{amount(g, g.value)}</span>
        {!reached && (
          <span className="mut">
            {' '}
            · <span className="nw">{amount(g, g.left)}</span> left
            {g.perDay != null && g.daysLeft > 1 && (
              <>
                , about <span className="nw">{amount(g, g.kind === 'minutes' ? Math.ceil(g.perDay / 5) * 5 : g.perDay)}</span> a day
              </>
            )}
            {g.daysLeft === 0 && ', no study day left this week'}
          </span>
        )}
      </p>
      <div
        className="progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={g.value}
        aria-valuenow={g.done}
        aria-label="Weekly goal"
      >
        <i style={{ width: `${Math.min(100, (g.done / g.value) * 100)}%` }} />
      </div>
    </div>
  );
}

/** What happens with sets left open on the days before. */
function LeftOpen({ open }: { open: OpenSet[] }) {
  if (!open.length) return null;
  const named = open.slice(-3).map((o) => `${SUBJECT[o.task.subject].short} from ${fmtDate(o.date, { weekday: 'long' })}`);
  const more = open.length - named.length;
  const one = open.length === 1;
  const all = open.every((o) => o.today);
  return (
    <p className="sm mut week-open">
      Not done: {named.join(', ')}
      {more > 0 && ` and ${more} more`}.{' '}
      {all
        ? `${one ? 'Its' : 'Their'} topics are in today’s plan and count here once done.`
        : `${one ? 'It comes' : 'They come'} back in a later set and then ${one ? 'counts' : 'count'} here.`}
    </p>
  );
}

/** This week so far: sets done of those planned, questions, score, study days and the streak, against last week. `running`: today is not over, or the exams are, so fewer questions is no news. */
export default function WeekCard({ compact = false, running = false }: { compact?: boolean; running?: boolean }) {
  const s = usePlanner();
  const w = useMemo(() => weekSummary(s, today()), [s]);
  const g = useMemo(() => goalProgress(s, today()), [s]);
  // nothing this week and nothing to come: no empty card after the last exam
  const over = phaseOf(today(), s).phase === 'after';
  if (!w.questions && !w.planned && !g && (over || !w.prev.questions)) return null;
  return (
    <section className={`card week${compact ? ' compact' : ''}`} aria-label="This week">
      <div className="shd">
        <h2>This week</h2>
        <span className="sm mut">
          {w.streak >= 2 && !compact ? (
            <>
              <b className="streak">{w.streak} days</b> in a row
            </>
          ) : (
            `${fmtDate(w.from)}${w.to !== w.from ? ` – ${fmtDate(w.to)}` : ''}`
          )}
        </span>
      </div>
      {g && <Goal g={g} />}
      {(w.planned > 0 || w.questions > 0) && (
        <dl className="week-figs">
          {w.planned > 0 && (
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
          )}
          <div className="wf qs">
            <dt>Questions</dt>
            <dd>
              <b>{w.questions}</b> {(!running || w.questions > w.prev.questions) && <Delta now={w.questions} before={w.prev.questions} />}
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
      )}
      <LeftOpen open={w.open} />
      {compact && !over && (
        <>
          <WeekReview />
          <Debrief />
        </>
      )}
      {!compact && w.prev.questions > 0 && (
        <p className="sm mut">
          Same days last week: {w.prev.questions} questions{w.prev.avg != null ? ` at ${w.prev.avg} %` : ''} on {w.prev.studyDays} days
          {w.prev.planned ? `, ${w.prev.done} of ${w.prev.planned} sets done` : ''}.
        </p>
      )}
    </section>
  );
}
