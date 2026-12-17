import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { addDays, daysBetween, fmtDate, today } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import type { PlannerState } from '../../domain/types';
import { ptBlocks, timeline, type SectionKind, type Timeline } from '../../engine/phases';
import Icon from './Icon';

export const SECTION_LABEL: Record<SectionKind, string> = {
  course: 'Lessons',
  ptPrep: 'PT prep',
  sprint: 'Revision',
  mock: 'Mock weeks',
  lba: 'LBA',
};

/** About the width of one character of a waypoint name (11 px mono), and the space kept between two names. */
const CH = 7.5;
const GAP = 8;

const place = (t: Timeline) => {
  const span = daysBetween(t.start, t.end) + 1;
  return (d: string) => (Math.min(Math.max(daysBetween(t.start, d), 0), span) / span) * 100;
};

/** The route above the sections: flown up to today, planned (dashed) after it, the aircraft at today and the exams as waypoints. */
function Track({ t, small }: { t: Timeline; small?: boolean }) {
  const at = place(t);
  const now = today();
  const x = now < t.start ? 0 : now > t.end ? 100 : at(now);
  return (
    <div className={`tl-track${small ? ' small' : ''}`} aria-hidden="true">
      <span className="tl-flown" style={{ width: `${x}%` }} />
      <span className="tl-planned" style={{ left: `${x}%` }} />
      {!small &&
        t.marks.map((m) => (
          <span
            key={m.kind + m.date}
            className={`tl-wpt ${m.kind}${(m.endDate ?? m.date) < now ? ' past' : ''}`}
            style={{ left: `${at(m.date)}%` }}
          />
        ))}
      <span className="tl-plane" style={{ left: `${x}%` }}>
        <Icon name="plane" />
      </span>
    </div>
  );
}

/** The sections as a band, under the route. */
function Bar({ t, small, width = 800 }: { t: Timeline; small?: boolean; width?: number }) {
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
          >
            {!small && (w / 100) * width >= SECTION_LABEL[s.kind].length * 7.5 + 14 && <em>{SECTION_LABEL[s.kind]}</em>}
          </span>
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
      <Track t={t} small />
      <Bar t={t} small />
    </Link>
  );
}

const short = (d: string) => fmtDate(d, { day: 'numeric', month: 'short' });
const when = (a: string, b?: string) => (b && b !== a ? `${short(a)} – ${short(b)}` : short(a));

/** The whole course as a flight plan: its sections, the progress tests and the LBA as waypoints, and where you are today. */
export default function TimelineBar({ state }: { state: PlannerState }) {
  const t = useMemo(() => timeline(state), [state]);
  const blocks = useMemo(() => ptBlocks(state), [state]);
  // the width of the route, so names that would touch can go a row up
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
  const at = place(t);
  const now = today();
  const months: string[] = [];
  // month names, but none so close to the end that it would be cut off
  for (let d = addDays(t.start, 1); d <= t.end; d = addDays(d, 1))
    if (d.endsWith('-01') && at(d) < 100 - (30 / width) * 100) months.push(d);
  // a name that would touch the one before it on its row goes a row up
  const ends = [-Infinity, -Infinity];
  const marks = t.marks.map((m) => {
    const x = at(m.date);
    const px = (x / 100) * width;
    const half = (m.name.length * CH) / 2;
    // a name at either end of the route is set inside it, so it is not cut off
    const edge = px - half < 0 ? 'l' : px + half > width ? 'r' : '';
    const from = edge === 'l' ? 0 : edge === 'r' ? width - 2 * half : px - half;
    const row = from >= ends[0] + GAP ? 0 : 1;
    ends[row] = from + 2 * half;
    return { ...m, x, row, edge };
  });
  const two = marks.some((m) => m.row === 1);
  const blockAt = (date: string) => blocks.find((b) => b.from <= date && b.to >= date);
  const next = t.marks.filter((m) => (m.endDate ?? m.date) >= now);
  const kinds = [...new Set(t.sections.map((s) => s.kind))];
  const dayNo = daysBetween(t.start, now) + 1;
  const span = daysBetween(t.start, t.end) + 1;
  return (
    <section className="card timeline" aria-label="Flight plan of the course">
      <div className="tl-head">
        <h2>Flight plan</h2>
        <span className="readout">
          {dayNo >= 1 && dayNo <= span ? (
            <>
              Day <b>{dayNo}</b> of {span} · {Math.round(courseShare(t) * 100)} % flown
            </>
          ) : dayNo < 1 ? (
            `Starts in ${1 - dayNo} days`
          ) : (
            'Course complete'
          )}
        </span>
      </div>
      <div className="tl" ref={ref}>
        <div className={`tl-marks${two ? ' two' : ''}`}>
          {marks.map((m) => (
            <Link
              key={m.kind + m.date}
              to="/exams"
              className={`tl-mark ${m.kind}${(m.endDate ?? m.date) < now ? ' past' : ''}${m.row ? ' up' : ''}${m.edge ? ` edge-${m.edge}` : ''}`}
              style={{ left: `${m.x}%` }}
              title={`${m.name}, ${m.endDate && m.endDate !== m.date ? `${fmtDate(m.date)} to ${fmtDate(m.endDate)}` : fmtDate(m.date)}`}
            >
              {m.name}
            </Link>
          ))}
        </div>
        <Track t={t} />
        <Bar t={t} width={width} />
        <div className="tl-months" aria-hidden="true">
          {months.map((d) => (
            <span key={d} style={{ left: `${at(d)}%` }}>
              {fmtDate(d, { month: 'short' })}
            </span>
          ))}
        </div>
      </div>
      <div className="tl-foot">
        <span className="readout sm">
          {short(t.start)} → {short(t.end)}
        </span>
        <div className="key">
          {kinds.map((k) => (
            <span key={k} className={`tl-key ${k}`}>
              <i />
              {SECTION_LABEL[k]}
            </span>
          ))}
          <span className="tl-key wpt">
            <i />
            Waypoint (exam)
          </span>
        </div>
      </div>
      {next.length > 0 && (
        <ul className="tl-next" aria-label="Next exams">
          {next.slice(0, 4).map((m) => {
            const d = daysBetween(now, m.date);
            const b = m.kind === 'pt' ? blockAt(m.date) : undefined;
            const subs = b?.subjects ?? [];
            return (
              <li key={m.kind + m.date} className={m.kind}>
                <b className="strip-id">{m.name}</b>
                <span className="strip-date">{when(m.date, m.endDate)}</span>
                <span className="strip-subj">
                  {subs.length
                    ? subs.map((c) => SUBJECT[c].short).join(' · ') + (b?.guessed ? ' (likely)' : '')
                    : m.kind === 'lba'
                      ? 'all subjects'
                      : 'subjects open'}
                </span>
                <span className="strip-ete">{d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
