import { useState } from 'react';
import { Link } from 'react-router-dom';
import { addDays, daysBetween, fmtDate, today, weekday } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import type { Mode, SubjectCode } from '../../domain/types';
import { daySummary } from '../../engine/insights';
import { entriesOn, isLesson, ptBlocks } from '../../engine/phases';
import { useStore } from '../../store/useStore';
import Hero from '../components/Hero';
import Icon from '../components/Icon';
import { scoreClass } from '../components/SyncPrompt';
import TimelineBar from '../components/TimelineBar';
import { forecastFrom, useForecast, usePlanner } from '../hooks';
import { MODE_LABEL, subjectGroup } from '../labels';

export default function Calendar() {
  const s = usePlanner();
  const toggleRest = useStore((x) => x.toggleRestDay);
  const [weeks, setWeeks] = useState(2);
  const [restMode, setRestMode] = useState(false);
  const from = forecastFrom(s);
  const start = addDays(from, -((weekday(from) + 6) % 7));
  const end = addDays(start, weeks * 7 - 1);
  const fc = useForecast(daysBetween(from, end) + 1);
  const byDate = Object.fromEntries(fc.map((f) => [f.date, f]));
  const t = today();
  const blocks = ptBlocks(s);
  const used = new Set(fc.flatMap((f) => f.plan.tasks.map((x) => x.mode)));
  const cells = [];
  // the week's sum, written under each week of the grid
  let wk = { planned: 0, done: 0, scored: 0, points: 0 };
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const f = byDate[d];
    const rest = s.settings.restDays.includes(d);
    // a progress test over several days: its name with the day of it
    const block = blocks.find((b) => d >= b.from && d <= b.to);
    const exams = [
      ...(block && block.days.some((e) => d >= e.date && d <= e.endDate)
        ? [
            {
              id: block.from,
              name:
                block.from === block.to
                  ? block.name
                  : `${block.name} · day ${daysBetween(block.from, d) + 1}/${daysBetween(block.from, block.to) + 1}`,
            },
          ]
        : []),
      ...s.exams.filter((e) => e.kind === 'lba' && d >= e.date && d <= e.endDate),
    ];
    const entries = entriesOn(s, d);
    const lessons = entries.filter(isLesson);
    const off = entries.find((e) => e.kind === 'holiday' || e.kind === 'free');
    const q = f ? f.plan.tasks.reduce((a, x) => a + x.questions, 0) : 0;
    // questions per subject, the biggest first
    const per = new Map<SubjectCode, number>();
    for (const x of f?.plan.tasks ?? []) per.set(x.subject, (per.get(x.subject) ?? 0) + x.questions);
    const bySubject = [...per].sort((a, b) => b[1] - a[1]);
    // a day already behind you: what you did on it
    const did = !f && d < t ? daySummary(s, d) : null;
    const doneDay = did ?? (d === t ? daySummary(s, d) : null);
    if (f && !rest) wk.planned += q;
    if (doneDay) {
      wk.done += doneDay.questions;
      if (doneDay.avg != null) {
        const n = doneDay.bySubject.reduce((a, x) => a + (x.avg != null ? x.questions : 0), 0) || doneDay.questions;
        wk.scored += n;
        wk.points += doneDay.avg * n;
      }
    }
    const body = (
      <>
        <span className="dn">
          <span className="dw">{fmtDate(d, { weekday: 'short' })}</span>
          {+d.slice(8)}
          {d.endsWith('-01') || d === start ? <span className="sm mut"> {fmtDate(d, { month: 'short' })}</span> : null}
        </span>
        {exams.map((e) => (
          <span key={e.id} className="ex">
            {e.name}
          </span>
        ))}
        {rest ? <span className="q mut">Rest day</span> : f && q > 0 && <span className="q">{q} Q</span>}
        {!rest && s.settings.focusDays?.[d] && (
          <span className="focus">
            Focus {SUBJECT[s.settings.focusDays[d].subject].short}
            {s.settings.focusDays[d].share === 'most' ? ' (mostly)' : ''}
          </span>
        )}
        {did && did.questions > 0 && (
          <span className="q did" title={`Done: ${did.questions} questions${did.avg != null ? ` at ${did.avg} %` : ''}`}>
            <Icon name="check" className="icon inline" />
            {did.questions} Q{did.avg != null && <b className={scoreClass(did.avg)}> {did.avg}&nbsp;%</b>}
          </span>
        )}
        {did && did.bySubject.length > 0 && (
          <span className="subs">
            {did.bySubject.slice(0, 2).map((x) => (
              <span key={x.subject} className="sub">
                <b data-sg={subjectGroup(x.subject)}>{SUBJECT[x.subject].short}</b> {x.questions}
              </span>
            ))}
            {did.bySubject.length > 2 && (
              <span className="sub mut">
                <span>
                  +{did.bySubject.length - 2}
                  <span className="wide-only"> more</span>
                </span>
              </span>
            )}
          </span>
        )}
        {f && !rest && bySubject.length > 0 && (
          <span className="subs">
            {bySubject.slice(0, 3).map(([code, n]) => (
              <span key={code} className="sub" title={`${SUBJECT[code].name}: ${n} questions`}>
                <b data-sg={subjectGroup(code)}>{SUBJECT[code].short}</b> {n}
              </span>
            ))}
            {bySubject.length > 3 && (
              <span className="sub mut">
                <span>
                  +{bySubject.length - 3}
                  <span className="wide-only"> more</span>
                </span>
              </span>
            )}
          </span>
        )}
        {f && !rest && (
          <span className="stack">
            {f.plan.tasks.map((x) => (
              <i key={x.id} className={`m-${x.mode}`} style={{ flex: x.questions }} />
            ))}
          </span>
        )}
        {!lessons.length && off && <span className="ev">{off.kind === 'holiday' ? 'Holiday' : 'No school'}</span>}
        {lessons.length > 0 && (
          <span className="ev" title="In class">
            <Icon name="school" className="icon inline" />
            {lessons.map((e) => (e.subject ? SUBJECT[e.subject].short : e.title)).join(' · ')}
          </span>
        )}
      </>
    );
    const cls = `cell ph-${f?.plan.phase ?? ''}${d === t ? ' today' : ''}${!f ? ' dim' : ''}${did?.questions ? ' did' : ''}${rest ? ' rest' : ''}`;
    cells.push(
      restMode && d >= t ? (
        <button key={d} className={cls} aria-pressed={rest} onClick={() => toggleRest(d)}>
          {body}
        </button>
      ) : (
        <Link key={d} className={cls} to={`/day/${d}`}>
          {body}
        </Link>
      ),
    );
    if (weekday(d) === 0) {
      const thisWeek = d >= t && addDays(d, -6) <= t;
      const avg = wk.scored ? Math.round(wk.points / wk.scored) : undefined;
      cells.push(
        <div key={`wk-${d}`} className="wk sm mut">
          <b>{thisWeek ? 'This week' : `Week of ${fmtDate(addDays(d, -6))}`}:</b>
          {!wk.planned && !wk.done && <span>nothing planned</span>}
          {wk.planned > 0 && <span>{wk.planned.toLocaleString('en-GB')} questions planned</span>}
          {wk.done > 0 && (
            <span>
              {wk.done.toLocaleString('en-GB')} done
              {avg != null && (
                <>
                  {' at '}
                  <b className={scoreClass(avg)}>{avg}&nbsp;%</b>
                </>
              )}
            </span>
          )}
        </div>,
      );
      wk = { planned: 0, done: 0, scored: 0, points: 0 };
    }
  }
  return (
    <main>
      <Hero page="/calendar">
        <h1>Calendar</h1>
        <p className="lede">What is coming, day by day. Tap a day to see its plan.</p>
      </Hero>
      <TimelineBar state={s} />
      <section>
        <div className="shd">
          <div className="key">
            {/* only the kinds of sets these weeks have */}
            {(Object.keys(MODE_LABEL) as Mode[])
              .filter((m) => used.has(m))
              .map((m) => (
                <span key={m} className={`m-${m}`}>
                  <i />
                  {MODE_LABEL[m]}
                </span>
              ))}
          </div>
          <div className="row">
            <select value={weeks} onChange={(e) => setWeeks(+e.target.value)} aria-label="Weeks shown">
              <option value={2}>2 weeks</option>
              <option value={4}>4 weeks</option>
              <option value={8}>8 weeks</option>
            </select>
            <button className={restMode ? 'pri' : ''} aria-pressed={restMode} onClick={() => setRestMode(!restMode)}>
              {restMode ? 'Done' : 'Plan rest days'}
            </button>
          </div>
        </div>
        {restMode && <p className="callout warn">Tap the days you want off, then press Done. Their work moves to the days around them.</p>}
        <div className="cal">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => (
            <div key={w} className="wd">
              {w}
            </div>
          ))}
          {cells}
        </div>
      </section>
    </main>
  );
}
