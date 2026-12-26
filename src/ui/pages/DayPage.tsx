import { useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { addDays, daysBetween, fmtDate, fmtMinutes, isISODate, today } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import { daySummary } from '../../engine/insights';
import { planDay } from '../../engine/planner';
import DayTime from '../components/DayTime';
import DayFocus from '../components/DayFocus';
import Hero from '../components/Hero';
import Icon from '../components/Icon';
import PlanView, { SchoolLine } from '../components/PlanView';
import { scoreClass } from '../components/SyncPrompt';
import { forecastFrom, useForecast, usePlanner } from '../hooks';
import { usePaging } from '../motion';
import { DAY_LABEL, MODE_LABEL, PHASE_LABEL, refLabel, subjectGroup } from '../labels';

export default function DayPage() {
  const { date = today() } = useParams();
  const s = usePlanner();
  const nav = useNavigate();
  const page = useRef<HTMLElement>(null);
  // swipe, arrow keys and the buttons go to the day before or after; Back still leads to where you came from
  const step = usePaging(page, date, (by) => {
    if (!isISODate(date)) return false;
    nav(`/day/${addDays(date, by)}`, { replace: true });
    return true;
  });
  const from = forecastFrom(s);
  const ahead = isISODate(date) && date >= from ? daysBetween(from, date) + 1 : 0;
  const fc = useForecast(Math.min(ahead, 120));
  if (!isISODate(date))
    return (
      <main>
        <p>Unknown date.</p>
      </main>
    );
  const plan = s.plans[date] ?? (ahead && ahead <= 120 ? fc[fc.length - 1].plan : planDay(date, s));
  // time and focus can be set on study days from today on
  const adjust = date >= today() && !['before', 'after', 'pt'].includes(plan.phase);
  const q = plan.tasks.reduce((a, x) => a + x.questions, 0);
  return (
    <main ref={page}>
      <div className="row">
        <Link className="btn ghost" to="/calendar">
          ‹ Calendar
        </Link>
        <span style={{ marginLeft: 'auto' }} />
        {date !== today() && (
          <Link className="btn ghost" to={`/day/${today()}`} replace>
            Today
          </Link>
        )}
        <button type="button" onClick={() => step(-1)} aria-label="Previous day" title="Previous day (←)">
          ‹
        </button>
        <button type="button" onClick={() => step(1)} aria-label="Next day" title="Next day (→)">
          ›
        </button>
      </div>
      <Hero>
        <span className="eyebrow">
          {PHASE_LABEL[plan.phase]} · {DAY_LABEL[plan.dayType]}
        </span>
        <h1>{fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h1>
        <p className="lede">
          {plan.tasks.length ? (
            <>
              {date < today() ? 'Planned: ' : ''}
              <b>{q} questions</b> in {plan.tasks.length} sets, about {fmtMinutes(plan.tasks.reduce((a, x) => a + x.minutes, 0))}.
            </>
          ) : (
            'No sets on this day.'
          )}
          {!s.plans[date] && date > today() ? ' A forecast: it adapts to your results until that day.' : ''}
        </p>
      </Hero>
      <SchoolLine date={date} />
      {date < today() && <DoneThatDay date={date} />}
      {date < today() && plan.tasks.length > 0 && <h2 className="day-planned">Planned that day</h2>}
      <div className={adjust ? 'today-grid' : undefined}>
        <div className={adjust ? 'today-main' : undefined}>
          <PlanView plan={plan} date={date} canSave={date <= today()} />
          {date <= today() && (
            <Link className="btn big add-btn" to={`/add?date=${date}`}>
              <Icon name="plus" />
              Add a result for this day
            </Link>
          )}
        </div>
        {adjust && (
          <aside className="today-side" aria-label="Change this day">
            <section className="card day-adjust">
              <h2>Change this day</h2>
              <DayTime date={date} label="Study time" />
              <DayFocus date={date} />
            </section>
          </aside>
        )}
      </div>
    </main>
  );
}

/** A day behind you: what you actually did, from History. */
function DoneThatDay({ date }: { date: string }) {
  const s = usePlanner();
  const logs = s.logs.filter((l) => l.date === date).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  if (!logs.length) return null;
  const sum = daySummary(s, date);
  return (
    <section className="card day-done">
      <div className="shd">
        <h2>
          <Icon name="check" className="icon inline" /> What you did
        </h2>
        <span className="sm mut">
          {sum.questions} questions
          {sum.avg != null && (
            <>
              {' · '}
              <b className={scoreClass(sum.avg)}>{sum.avg}&nbsp;%</b>
            </>
          )}
          {' · '}
          {sum.minutesEstimated ? 'about ' : ''}
          {fmtMinutes(sum.minutes)}
        </span>
      </div>
      <ul className="day-done-list">
        {logs.map((l) => {
          const refs = l.subtopics?.length ? l.subtopics : l.topics;
          return (
            <li key={l.id}>
              <span>
                <b data-sg={subjectGroup(l.subject)}>{SUBJECT[l.subject].short}</b> {MODE_LABEL[l.mode]}
              </span>
              {refs.length > 0 && <span className="sm mut day-refs">{refs.map(refLabel).join(' · ')}</span>}
              <span className="sm">{l.questions} Q</span>
              <b className={scoreClass(l.pct)}>{l.pct == null ? '–' : <>{l.pct}&nbsp;%</>}</b>
              <Link className="btn ghost sm" to={`/add?edit=${l.id}`} aria-label="Edit this result" title="Edit">
                <Icon name="pencil" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
