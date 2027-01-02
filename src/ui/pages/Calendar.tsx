import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { addDays, daysBetween, fmtDate, today, weekday } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import type { Mode, SubjectCode } from '../../domain/types';
import { daySummary } from '../../engine/insights';
import { entriesOn, isLesson, lbaExams, phaseOf, ptBlocks } from '../../engine/phases';
import { useStore } from '../../store/useStore';
import Hero from '../components/Hero';
import Icon from '../components/Icon';
import { scoreClass } from '../components/SyncPrompt';
import TimelineBar from '../components/TimelineBar';
import { forecastFrom, useForecast, usePlanner } from '../hooks';
import { usePaging } from '../motion';
import { MODE_LABEL, subjectGroup } from '../labels';

/** Days ahead the plan is worked out for. */
const MAX_AHEAD = 120;

export default function Calendar() {
  const s = usePlanner();
  const toggleRest = useStore((x) => x.toggleRestDay);
  // the weeks shown stand in the address, so coming back from a day finds them again
  const [params, setParams] = useSearchParams();
  const weeks = [2, 4, 8].find((x) => x === Number(params.get('weeks'))) ?? 2;
  const page = useRef<HTMLElement>(null);
  const [restMode, setRestMode] = useState(false);
  const from = forecastFrom(s);
  const first = addDays(from, -((weekday(from) + 6) % 7));
  // back to the week of the first result, ahead as far as the plan is worked out
  const oldest = s.logs.reduce((a, l) => (l.date < a ? l.date : a), first);
  const least = Math.min(0, Math.floor(daysBetween(first, oldest) / 7));
  const most = Math.max(0, Math.floor((MAX_AHEAD - weeks * 7) / 7));
  const off = Math.max(least, Math.min(most, Math.round(Number(params.get('from')) || 0)));
  const show = (o: number, w: number) =>
    setParams({ ...(o ? { from: String(o) } : {}), ...(w !== 2 ? { weeks: String(w) } : {}) }, { replace: true });
  const step = usePaging(page, `${off}/${weeks}`, (by) => {
    const next = Math.max(least, Math.min(most, off + by * weeks));
    if (next === off) return false;
    show(next, weeks);
    return true;
  });
  const start = addDays(first, off * 7);
  const full = addDays(start, weeks * 7 - 1);
  // after the last exam nothing is planned: the weeks end with it, and later ones say so instead of showing empty days
  const lastExam = lbaExams(s).reduce((a, e) => (e.endDate > a ? e.endDate : a), '');
  const lastDay = lastExam && [lastExam, ...s.logs.map((l) => l.date)].reduce((a, d) => (d > a ? d : a));
  const over = !!lastDay && start > lastDay;
  const close = lastDay ? addDays(lastDay, (7 - weekday(lastDay)) % 7) : full;
  const end = !over && close < full ? close : full;
  const fc = useForecast(Math.max(1, daysBetween(from, end) + 1));
  const byDate = Object.fromEntries(fc.map((f) => [f.date, f]));
  const t = today();
  const after = phaseOf(t, s).phase === 'after';
  const blocks = ptBlocks(s);
  const used = new Set(fc.flatMap((f) => f.plan.tasks.map((x) => x.mode)));
  const nothing = !s.exams.length && !s.logs.length && !s.timetable.length && fc.every((f) => !f.plan.tasks.length);
  const cells = [];
  // the week's sum, written under each week of the grid
  let wk = { planned: 0, done: 0, scored: 0, points: 0 };
  for (let d = start; d <= end && !over; d = addDays(d, 1)) {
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
      <section ref={page}>
        <div className="cal-go">
          <button type="button" onClick={() => step(-1)} disabled={off <= least} aria-label="Earlier weeks" title="Earlier weeks (←)">
            ‹
          </button>
          <b className="cal-when">
            {fmtDate(start, { day: 'numeric', month: 'short' })} – {fmtDate(end, { day: 'numeric', month: 'short' })}
          </b>
          <button type="button" onClick={() => step(1)} disabled={off >= most} aria-label="Later weeks" title="Later weeks (→)">
            ›
          </button>
          {off !== 0 && (
            <button type="button" className="ghost cal-back" onClick={() => show(0, weeks)} title="Back to this week">
              Today
            </button>
          )}
          <select value={weeks} onChange={(e) => show(off, +e.target.value)} aria-label="Weeks shown">
            <option value={2}>2 weeks</option>
            <option value={4}>4 weeks</option>
            <option value={8}>8 weeks</option>
          </select>
        </div>
        {over && (
          <p className="callout">
            {after ? 'All exams are written' : 'The LBA is behind you by then'}: nothing is planned here. Go back with ‹ to see what you
            did.
          </p>
        )}
        {!over && nothing && (
          <p className="callout">
            <Icon name="info" />
            <span>
              Your sets, lessons and exams appear here once the planner knows your course. <Link to="/">Set it up</Link>
            </span>
          </p>
        )}
        {!over && (
          <div className="cal">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => (
              <div key={w} className="wd">
                {w}
              </div>
            ))}
            {cells}
          </div>
        )}
        {!over && !after && (
          <div className="shd cal-foot">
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
            <button className={restMode ? 'pri' : ''} aria-pressed={restMode} onClick={() => setRestMode(!restMode)}>
              {restMode ? 'Done' : 'Plan rest days'}
            </button>
          </div>
        )}
        {restMode && <p className="callout warn">Tap the days you want off, then press Done. Their work moves to the days around them.</p>}
      </section>
      <TimelineBar state={s} />
    </main>
  );
}
