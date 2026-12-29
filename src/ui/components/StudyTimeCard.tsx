import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtDate, fmtMinutes, today, weekday } from '../../domain/dates';
import { TIME_DAYS, studyTime, type StudyDay } from '../../engine/insights';
import { usePlanner } from '../hooks';
import { Delta } from './WeekCard';

const L = 34; // room for the hour labels
const T = 8;
const B = 18; // room for the dates
const GAP = 2;

/** A bar from the baseline up, its top corners rounded (4px, less on a short bar). */
const bar = (x0: number, top: number, base: number, w: number) => {
  const r = Math.min(4, (base - top) / 2, w / 2);
  return `M${x0},${base} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + w - r} Q${x0 + w},${top} ${x0 + w},${top + r} V${base} Z`;
};

const tip = (d: StudyDay) =>
  `${fmtDate(d.date)}: ${d.minutes ? fmtMinutes(d.minutes) : 'nothing'} studied${d.planned ? `, ${fmtMinutes(d.planned)} planned` : d.planned === 0 ? ', rest day' : ''}`;

/** Minutes studied per day over the last four weeks as bars, the plan as a line over each, with the week and the average. */
/** The element's width in CSS pixels, so the chart's text keeps its size on every screen. */
function useWidth(fallback: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export default function StudyTimeCard() {
  const s = usePlanner();
  const t = useMemo(() => studyTime(s, today()), [s]);
  const [ref, W] = useWidth(560);
  const H = W < 420 ? 140 : 170;
  if (!t.days.some((d) => d.minutes > 0)) return null;
  // said only where some of the time is worked out
  const some = t.timedShare < 0.995;
  const max = Math.max(60, ...t.days.map((d) => Math.max(d.minutes, d.planned ?? 0)));
  // gridlines every hour, or every two when the days are long
  const stepH = max > 300 ? 2 : 1;
  const top = Math.ceil(max / 60 / stepH) * stepH * 60;
  const slot = (W - L) / TIME_DAYS;
  const bw = slot - GAP * 2;
  const x = (i: number) => L + i * slot + GAP;
  const y = (m: number) => T + (H - T - B) * (1 - m / top);
  const lines = Array.from({ length: top / 60 / stepH }, (_, i) => (i + 1) * stepH * 60);
  return (
    <section className="card week study-time" aria-label="Study time">
      <div className="shd">
        <h2>Study time</h2>
        <span className="sm mut">last {TIME_DAYS / 7} weeks</span>
      </div>
      <dl className={`week-figs${some ? ' three' : ' two'}`}>
        <div className="wf qs">
          <dt>This week</dt>
          <dd>
            <b>{fmtMinutes(t.week)}</b> <Delta now={t.week} before={t.prevWeek} fmt={fmtMinutes} />
          </dd>
        </div>
        <div className="wf days">
          <dt>Per study day</dt>
          <dd>
            <b>{t.perStudyDay != null ? fmtMinutes(t.perStudyDay) : '–'}</b>
          </dd>
        </div>
        {some && (
          <div className="wf score">
            <dt>Timed or entered</dt>
            <dd>
              <b>{Math.round(t.timedShare * 100)} %</b>
            </dd>
          </div>
        )}
      </dl>
      <div ref={ref} className="st-wrap">
        <svg
          className="st-chart"
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Minutes studied per day over the last four weeks"
        >
          {lines.map((m) => (
            <g key={m}>
              <line className="st-grid" x1={L} x2={W} y1={y(m)} y2={y(m)} />
              <text className="st-t" x={L - 6} y={y(m) + 3} textAnchor="end">
                {m / 60} h
              </text>
            </g>
          ))}
          <line className="st-base" x1={L} x2={W} y1={y(0)} y2={y(0)} />
          {t.days.map((d, i) => (
            <g key={d.date} className="st-day">
              {d.minutes > 0 && <path className="st-bar" d={bar(x(i), y(d.minutes), y(0), bw)} />}
              {d.planned != null && d.planned > 0 && (
                <line className="st-plan" x1={x(i) - 1} x2={x(i) + bw + 1} y1={y(d.planned)} y2={y(d.planned)} />
              )}
              {/* Mondays, except where the label would run into "today" */}
              {weekday(d.date) === 1 && x(i) < W - 70 && (
                <text className="st-t" x={x(i)} y={H - 4}>
                  {fmtDate(d.date, { day: 'numeric', month: 'short' })}
                </text>
              )}
              {/* the whole column answers the pointer, not just the bar */}
              <rect className="st-hit" x={x(i) - GAP} y={T} width={slot} height={H - T - B}>
                <title>{tip(d)}</title>
              </rect>
            </g>
          ))}
          <text className="st-t" x={W} y={H - 4} textAnchor="end">
            today
          </text>
        </svg>
      </div>
      <p className="st-key sm mut">
        <span className="st-key-bar" aria-hidden="true" /> studied <span className="st-key-plan" aria-hidden="true" /> planned that day
        {t.timedShare < 1 && ' · without timer or minutes, the time is estimated from the questions at your pace'}
      </p>
      <details className="st-table">
        <summary className="sm">As a table</summary>
        <table className="sm">
          <thead>
            <tr>
              <th>Day</th>
              <th>Studied</th>
              <th>Planned</th>
            </tr>
          </thead>
          <tbody>
            {[...t.days]
              .reverse()
              .filter((d) => d.minutes || d.planned)
              .map((d) => (
                <tr key={d.date}>
                  <td>{fmtDate(d.date)}</td>
                  <td>{d.minutes ? fmtMinutes(d.minutes) : '–'}</td>
                  <td>{d.planned ? fmtMinutes(d.planned) : '–'}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
