import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { addDays, daysBetween, fmtDate, today } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import type { PlannerState } from '../../domain/types';
import { ptBlocks, timeline, type SectionKind, type Timeline } from '../../engine/phases';
import { subjectGroup } from '../labels';
import Icon from './Icon';

export const SECTION_LABEL: Record<SectionKind, string> = {
  course: 'Lessons',
  ptPrep: 'PT prep',
  sprint: 'Revision',
  mock: 'Mock weeks',
  lba: 'LBA',
};

const place = (t: Timeline) => {
  const span = daysBetween(t.start, t.end) + 1;
  return (d: string) => (Math.min(Math.max(daysBetween(t.start, d), 0), span) / span) * 100;
};

/** The route of the small flight plan: flown up to today, planned (dashed) after it, the aircraft at today. */
function MiniTrack({ t }: { t: Timeline }) {
  const now = today();
  const x = now < t.start ? 0 : now > t.end ? 100 : place(t)(now);
  return (
    <div className="tl-track" aria-hidden="true">
      <span className="tl-flown" style={{ width: `${x}%` }} />
      <span className="tl-planned" style={{ left: `${x}%` }} />
      <span className="tl-plane" style={{ left: `${x}%` }}>
        <Icon name="plane" />
      </span>
    </div>
  );
}

/** The sections as a band, under the route. */
function Bar({ t, small }: { t: Timeline; small?: boolean }) {
  const at = place(t);
  const span = daysBetween(t.start, t.end) + 1;
  const now = today();
  return (
    <div className={`tl-bar${small ? ' small' : ''}`}>
      {t.sections.map((s) => {
        const w = ((daysBetween(s.from, s.to) + 1) / span) * 100;
        return (
          <span
            key={s.from}
            className={`tl-sec ${s.kind}${s.to < now ? ' past' : ''}`}
            style={{ left: `${at(s.from)}%`, width: `${w}%` }}
            title={`${SECTION_LABEL[s.kind]}: ${fmtDate(s.from)} to ${fmtDate(s.to)}`}
          />
        );
      })}
    </div>
  );
}

/** How far through the course you are, as a share of its days. */
export const courseShare = (t: Timeline) =>
  Math.min(1, Math.max(0, (daysBetween(t.start, today()) + 1) / (daysBetween(t.start, t.end) + 1)));

/** A small route of the course for Today's figures. */
export function MiniTimeline({ state }: { state: PlannerState }) {
  const t = useMemo(() => timeline(state), [state]);
  if (!t) return null;
  return (
    <Link to="/calendar" className="tl-mini" aria-label={`Flight plan: ${Math.round(courseShare(t) * 100)} % of the way`}>
      <MiniTrack t={t} />
      <Bar t={t} small />
    </Link>
  );
}

const short = (d: string) => fmtDate(d, { day: 'numeric', month: 'short' });
const when = (a: string, b?: string) => (b && b !== a ? `${short(a)} – ${short(b)}` : short(a));

/** The drawing of the flight, in px: the height of the cruise and of the ground, and the height of all of it. */
const CRUISE = 20;
const GROUND = 88;
const SKY = 94;
/** The space kept between two waypoint names. */
const GAP = 10;

/** The flight as a side view `width` px wide: a climb after the start, the cruise, and the descent to the landing at `land`. */
function flight(width: number, land: number) {
  const climb = Math.min(90, land * 0.16);
  const ease = (k: number) => k * k * (3 - 2 * k);
  const y = (x: number) => {
    const k = x < climb ? x / climb : x > land ? 0 : x > land - climb ? (land - x) / climb : 1;
    return GROUND - (GROUND - CRUISE) * ease(Math.max(0, Math.min(1, k)));
  };
  /** The line between two points of it, fine enough to look round. */
  const line = (a: number, b: number) => {
    const n = Math.max(1, Math.ceil((b - a) / 4));
    return Array.from({ length: n + 1 }, (_, i) => {
      const x = a + ((b - a) * i) / n;
      return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y(x).toFixed(1)}`;
    }).join('');
  };
  return { y, line, area: `${line(0, width)}L${width} ${SKY}L0 ${SKY}Z` };
}

/** The whole course as one flight: from the first day to the landing at the LBA, the exams as waypoints, the aircraft at today. */
export default function TimelineBar({ state }: { state: PlannerState }) {
  const t = useMemo(() => timeline(state), [state]);
  const blocks = useMemo(() => ptBlocks(state), [state]);
  const clip = useId();
  // the drawing is in px, so the line and the aircraft keep their shape at every width
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth || 800));
    ro.observe(el);
    setWidth(el.clientWidth || 800);
    return () => ro.disconnect();
  }, [t]);
  if (!t) return null;
  const now = today();
  const px = (d: string) => (place(t)(d) / 100) * width;
  const lba = t.marks.find((m) => m.kind === 'lba');
  const f = flight(width, lba ? px(lba.date) : width);
  const here = now < t.start ? 0 : now > t.end ? width : px(now);
  const months: string[] = [];
  // month names, but none so close to the end that it would be cut off
  for (let d = addDays(t.start, 1); d <= t.end; d = addDays(d, 1)) if (d.endsWith('-01') && px(d) < width - 30) months.push(d);
  const next = t.marks.filter((m) => (m.endDate ?? m.date) >= now);
  // a name that would touch the one before it on its row goes a row up; dates only where there is room for them
  const dates = width >= 620;
  const ends = [-Infinity, -Infinity];
  const marks = t.marks.map((m) => {
    const x = px(m.date);
    const half = Math.max(m.name.length * 7.6, dates ? short(m.date).length * 6.6 : 0) / 2;
    // a name at either end is set inside the drawing, so it is not cut off
    const left = Math.max(0, Math.min(width - 2 * half, x - half));
    const row = left >= ends[0] + GAP ? 0 : 1;
    ends[row] = left + 2 * half;
    return { ...m, x, row, mid: left + half, past: (m.endDate ?? m.date) < now, next: m === next[0] };
  });
  const row = dates ? 34 : 20;
  const two = marks.some((m) => m.row === 1);
  const blockAt = (date: string) => blocks.find((b) => b.from <= date && b.to >= date);
  const kinds = [...new Set(t.sections.map((s) => s.kind))];
  const dayNo = daysBetween(t.start, now) + 1;
  const span = daysBetween(t.start, t.end) + 1;
  return (
    <section className="card fp" aria-label="Flight plan of the course">
      <div className="fp-head">
        <div>
          <h2>Flight plan</h2>
          <p className="sm mut">
            {short(t.start)} to {short(t.end)}
          </p>
        </div>
        {dayNo >= 1 && dayNo <= span ? (
          <p className="fp-flown">
            <b>
              {Math.round(courseShare(t) * 100)}
              <small>%</small>
            </b>
            <span className="sm mut">
              flown
              <br />
              day {dayNo} of {span}
            </span>
          </p>
        ) : (
          <p className="sm mut">{dayNo < 1 ? `Starts in ${1 - dayNo} days` : 'Course complete'}</p>
        )}
      </div>
      <div className="fp-draw" ref={ref}>
        <div className="fp-names" style={{ height: two ? row * 2 : row }}>
          {marks.map((m) => (
            <Link
              key={m.kind + m.date}
              to="/exams"
              className={`fp-name ${m.kind}${m.past ? ' past' : ''}${m.next ? ' next' : ''}`}
              style={{ left: m.mid, bottom: m.row * row }}
              title={`${m.name}, ${m.endDate && m.endDate !== m.date ? `${fmtDate(m.date)} to ${fmtDate(m.endDate)}` : fmtDate(m.date)}`}
            >
              <b>{m.name}</b>
              {dates && <span>{short(m.date)}</span>}
            </Link>
          ))}
        </div>
        <div className="fp-sky" aria-hidden="true">
          <svg width={width} height={SKY} viewBox={`0 0 ${width} ${SKY}`}>
            <clipPath id={clip}>
              <path d={f.area} />
            </clipPath>
            <g clipPath={`url(#${clip})`}>
              {t.sections.map((s) => (
                <rect
                  key={s.from}
                  className={`fp-air ${s.kind}${s.to < now ? ' past' : ''}`}
                  x={px(s.from)}
                  y={0}
                  width={((daysBetween(s.from, s.to) + 1) / span) * width}
                  height={SKY}
                />
              ))}
            </g>
            {marks.map((m) => (
              <line
                key={m.date + m.kind}
                className={`fp-stem ${m.kind}${m.past ? ' past' : ''}`}
                x1={m.x}
                x2={m.x}
                y1={m.kind === 'lba' ? 0 : f.y(m.x)}
                y2={SKY}
              />
            ))}
            <path className="fp-planned" d={f.line(here, width)} />
            {here > 0 && <path className="fp-done" d={f.line(0, here)} pathLength={1} />}
            {marks.map((m) => (
              <g key={m.kind + m.date} className={`fp-wpt ${m.kind}${m.past ? ' past' : ''}${m.next ? ' next' : ''}`}>
                {m.next && <circle className="halo" cx={m.x} cy={f.y(m.x)} r={10} />}
                <circle cx={m.x} cy={f.y(m.x)} r={5} />
              </g>
            ))}
          </svg>
          {now <= t.end && (
            <>
              {here > 34 && here < width - 34 && (
                <span className="fp-today" style={{ left: here, top: f.y(here) + 15 }}>
                  Today
                </span>
              )}
              <span className="fp-plane" style={{ offsetPath: `path('${f.line(0, Math.max(1, here))}')` }}>
                <Icon name="plane" />
              </span>
            </>
          )}
        </div>
        <Bar t={t} />
        <div className="fp-months" aria-hidden="true">
          {months.map((d) => (
            <span key={d} style={{ left: px(d) }}>
              {fmtDate(d, { month: 'short' })}
            </span>
          ))}
        </div>
      </div>
      <div className="key">
        {kinds.map((k) => (
          <span key={k} className={`tl-key ${k}`}>
            <i />
            {SECTION_LABEL[k]}
          </span>
        ))}
      </div>
      {next.length > 0 && (
        <ul className="fp-next" aria-label="Next exams">
          {next.slice(0, 4).map((m, i) => {
            const d = daysBetween(now, m.date);
            const b = m.kind === 'pt' ? blockAt(m.date) : undefined;
            const subs = b?.subjects ?? [];
            return (
              <li key={m.kind + m.date} className={`${m.kind}${i === 0 ? ' first' : ''}`}>
                <span className="fp-exam">
                  <b>{m.name}</b>
                  <span className="sm mut">{when(m.date, m.endDate)}</span>
                </span>
                <span className="fp-in">
                  {d <= 0 ? (
                    <b>Today</b>
                  ) : d === 1 ? (
                    <b>Tomorrow</b>
                  ) : (
                    <>
                      <b>{d}</b> days
                    </>
                  )}
                </span>
                <span className="fp-subs">
                  {subs.length
                    ? subs.map((c) => (
                        <b key={c} data-sg={subjectGroup(c)}>
                          {SUBJECT[c].short}
                        </b>
                      ))
                    : m.kind === 'lba'
                      ? 'All subjects'
                      : 'Subjects open'}
                  {b?.guessed && subs.length > 0 && <span className="mut">likely</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
