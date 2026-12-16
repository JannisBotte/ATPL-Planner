import { Link, useParams } from 'react-router-dom';
import { addDays, daysBetween, fmtDate, fmtMinutes, isISODate, today } from '../../domain/dates';
import { planDay } from '../../engine/planner';
import { useStore } from '../../store/useStore';
import ExtraForm from '../components/ExtraForm';
import Hero from '../components/Hero';
import Icon from '../components/Icon';
import PlanView, { SchoolLine } from '../components/PlanView';
import { forecastFrom, useForecast, usePlanner } from '../hooks';
import { DAY_LABEL, PHASE_LABEL } from '../labels';

export default function DayPage() {
  const { date = today() } = useParams();
  const s = usePlanner();
  const toggleRest = useStore((x) => x.toggleRestDay);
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
  const rest = s.settings.restDays.includes(date);
  const q = plan.tasks.reduce((a, x) => a + x.questions, 0);
  return (
    <main>
      <div className="row">
        <Link className="btn ghost" to="/calendar">
          ‹ Calendar
        </Link>
        <span style={{ marginLeft: 'auto' }} />
        <Link className="btn" to={`/day/${addDays(date, -1)}`} aria-label="Previous day">
          ‹
        </Link>
        <Link className="btn" to={`/day/${addDays(date, 1)}`} aria-label="Next day">
          ›
        </Link>
      </div>
      <Hero>
        <span className="eyebrow">
          {PHASE_LABEL[plan.phase]} · {DAY_LABEL[plan.dayType]}
        </span>
        <h1>{fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h1>
        <p className="lede">
          {plan.tasks.length ? (
            <>
              <b>{q} questions</b> in {plan.tasks.length} sets, about {fmtMinutes(plan.tasks.reduce((a, x) => a + x.minutes, 0))}.
            </>
          ) : (
            'No sets on this day.'
          )}
          {!s.plans[date] && date > today() ? ' A forecast: it adapts to your results until that day.' : ''}
        </p>
      </Hero>
      <SchoolLine date={date} />
      <PlanView plan={plan} date={date} canSave={date <= today()} />
      {date >= today() && (
        <div className="row">
          <button onClick={() => toggleRest(date)}>
            <Icon name="calendar" />
            {rest ? 'Plan this day again' : 'Make this a rest day'}
          </button>
        </div>
      )}
      {date <= today() && (
        <details className="card">
          <summary>Save extra questions for this day</summary>
          <div style={{ marginTop: 12 }}>
            <ExtraForm date={date} />
          </div>
        </details>
      )}
    </main>
  );
}
