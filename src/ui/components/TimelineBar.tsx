import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { addDays, daysBetween, fmtDate, today } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import type { PlannerState } from '../../domain/types';
import { progressTests, timeline, type SectionKind, type Timeline } from '../../engine/phases';

export const SECTION_LABEL: Record<SectionKind, string> = {
  course: 'Lessons',
  ptPrep: 'PT prep',
  sprint: 'Revision',
  mock: 'Mock weeks',
  lba: 'LBA',
};

/** Marks closer than this (share of the bar) go on a second row so their names do not overlap. */
const NEAR = 0.07;

const place = (t: Timeline) => {
  const span = daysBetween(t.start, t.end) + 1;
  return (d: string) => (Math.min(Math.max(daysBetween(t.start, d), 0), span) / span) * 100;
};

/** The sections as a bar, with today; on its own (small) or inside the full timeline. */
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
          >
            {!small && w >= 14 && <em>{SECTION_LABEL[s.kind]}</em>}
          </span>
        );
      })}
      {now >= t.start && now <= t.end && <span className="tl-today" style={{ left: `${at(now)}%` }} title="Today" />}
    </div>
  );
}

/** How far through the course you are, as a share of its days. */
export const courseShare = (t: Timeline) =>
  Math.min(1, Math.max(0, (daysBetween(t.start, today()) + 1) / (daysBetween(t.start, t.end) + 1)));

/** A small bar of the course for Today's figures. */
export function MiniTimeline({ state }: { state: PlannerState }) {
  const t = useMemo(() => timeline(state), [state]);
  if (!t) return null;
  return (
    <Link to="/calendar" className="tl-mini" aria-label={`Course timeline: ${Math.round(courseShare(t) * 100)} % of the way`}>
      <Bar t={t} small />
    </Link>
  );
}

/** The whole course at a glance: its sections, the progress tests, the LBA and where you are today. */
export default function TimelineBar({ state }: { state: PlannerState }) {
  const t = useMemo(() => timeline(state), [state]);
  if (!t) return null;
  const at = place(t);
  const now = today();
  const months: string[] = [];
  for (let d = addDays(t.start, 1); d <= t.end; d = addDays(d, 1)) if (d.endsWith('-01')) months.push(d);
  // names that would touch the one before go a row up
  let last = -1;
  let lastRow = 0;
  const marks = t.marks.map((m) => {
    const x = at(m.date);
    const row = last >= 0 && x - last < NEAR * 100 && lastRow === 0 ? 1 : 0;
    last = x;
    lastRow = row;
    return { ...m, x, row };
  });
  const two = marks.some((m) => m.row === 1);
  const pts = progressTests(state);
  const subjectsOf = (date: string) => pts.find((e) => e.date === date)?.subjects ?? [];
  // subjects the plan guesses (not set on the exam yet)
  const guessed = (date: string) => !state.exams.some((e) => e.kind === 'pt' && e.date === date && e.subjects.length);
  const next = t.marks.filter((m) => m.date >= now);
  const kinds = [...new Set(t.sections.map((s) => s.kind))];
  const dayNo = daysBetween(t.start, now) + 1;
  const span = daysBetween(t.start, t.end) + 1;
  return (
    <section className="card timeline" aria-label="Timeline of the course">
      <div className="tl-head">
        <h2>Timeline</h2>
        <span className="sm mut">
          {dayNo >= 1 && dayNo <= span ? (
            <>
              Day <b>{dayNo}</b> of {span} · {Math.round(courseShare(t) * 100)} % of the way
            </>
          ) : (
            `${fmtDate(t.start, { day: 'numeric', month: 'short', year: 'numeric' })} to ${fmtDate(t.end, { day: 'numeric', month: 'short', year: 'numeric' })}`
          )}
        </span>
      </div>
      <div className="tl">
        <div className={`tl-marks${two ? ' two' : ''}`}>
          {marks.map((m) => (
            <Link
              key={m.kind + m.date}
              to="/exams"
              className={`tl-mark ${m.kind}${m.date < now ? ' past' : ''}${m.row ? ' up' : ''}`}
              style={{ left: `${m.x}%` }}
              title={`${m.name}, ${fmtDate(m.date)}`}
            >
              {m.name}
            </Link>
          ))}
        </div>
        <Bar t={t} />
        <div className="tl-months" aria-hidden="true">
          {months.map((d) => (
            <span key={d} style={{ left: `${at(d)}%` }}>
              {fmtDate(d, { month: 'short' })}
            </span>
          ))}
        </div>
      </div>
      <div className="tl-foot">
        <div className="key">
          {kinds.map((k) => (
            <span key={k} className={`tl-key ${k}`}>
              <i />
              {SECTION_LABEL[k]}
            </span>
          ))}
          <span className="tl-key today">
            <i />
            Today
          </span>
        </div>
      </div>
      {next.length > 0 && (
        <ul className="tl-next">
          {next.slice(0, 4).map((m) => {
            const d = daysBetween(now, m.date);
            const subs = m.kind === 'pt' ? subjectsOf(m.date) : [];
            return (
              <li key={m.kind + m.date} className={m.kind}>
                <b>{m.name}</b>
                <span>{fmtDate(m.date)}</span>
                <span className="mut">
                  {subs.length
                    ? subs.map((c) => SUBJECT[c].short).join(', ') + (guessed(m.date) ? ' (likely)' : '')
                    : m.kind === 'lba'
                      ? 'all subjects'
                      : 'subjects open'}
                </span>
                <span className="tl-in">{d === 0 ? 'today' : `in ${d} days`}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
