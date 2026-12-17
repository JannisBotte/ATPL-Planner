import { useMemo } from 'react';
import { addDays, daysBetween, fmtDate, today } from '../../domain/dates';
import type { PlannerState } from '../../domain/types';
import { timeline, type SectionKind } from '../../engine/phases';

export const SECTION_LABEL: Record<SectionKind, string> = {
  course: 'Lessons',
  ptPrep: 'PT prep',
  sprint: 'Revision',
  mock: 'Mock weeks',
  lba: 'LBA',
};

/** The whole course at a glance: its sections, the progress tests, the LBA and where you are today. */
export default function TimelineBar({ state }: { state: PlannerState }) {
  const t = useMemo(() => timeline(state), [state]);
  if (!t) return null;
  const span = daysBetween(t.start, t.end) + 1;
  const at = (d: string) => (Math.min(Math.max(daysBetween(t.start, d), 0), span) / span) * 100;
  const now = today();
  const months: string[] = [];
  for (let d = addDays(t.start, 1); d <= t.end; d = addDays(d, 1)) if (d.endsWith('-01')) months.push(d);
  const next = t.marks.filter((m) => m.date >= now);
  const kinds = [...new Set(t.sections.map((s) => s.kind))];
  return (
    <section className="card timeline" aria-label="Timeline of the course">
      <div className="tl-head">
        <h2>Timeline</h2>
        <span className="sm mut">
          {fmtDate(t.start, { day: 'numeric', month: 'short', year: 'numeric' })} to{' '}
          {fmtDate(t.end, { day: 'numeric', month: 'short', year: 'numeric' })}
        </span>
      </div>
      <div className="tl">
        <div className="tl-marks" aria-hidden="true">
          {t.marks.map((m) => (
            <span key={m.kind + m.date} className={`tl-mark ${m.kind}${m.date < now ? ' past' : ''}`} style={{ left: `${at(m.date)}%` }}>
              {m.name}
            </span>
          ))}
        </div>
        <div className="tl-bar">
          {t.sections.map((s) => (
            <span
              key={s.from}
              className={`tl-sec ${s.kind}${s.to < now ? ' past' : ''}`}
              style={{ left: `${at(s.from)}%`, width: `${((daysBetween(s.from, s.to) + 1) / span) * 100}%` }}
              title={`${SECTION_LABEL[s.kind]}: ${fmtDate(s.from)} to ${fmtDate(s.to)}`}
            />
          ))}
          {now >= t.start && now <= t.end && <span className="tl-today" style={{ left: `${at(now)}%` }} title="Today" />}
        </div>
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
        {next.length > 0 && (
          <ul className="tl-next">
            {next.slice(0, 4).map((m) => (
              <li key={m.kind + m.date}>
                <b>{m.name}</b> {fmtDate(m.date)} · {daysBetween(now, m.date) === 0 ? 'today' : `in ${daysBetween(now, m.date)} days`}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
