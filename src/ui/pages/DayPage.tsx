import { Link, useParams } from 'react-router-dom';
import { addDays, fmtDate, isISODate, today } from '../../domain/dates';
import { useStore } from '../../store/useStore';
import ExtraForm from '../components/ExtraForm';
import Hero from '../components/Hero';
import PlanView from '../components/PlanView';
import { forecastFrom, useForecast, usePlanner } from '../hooks';
import { DAY_LABEL, PHASE_LABEL } from '../labels';
import { planDay } from '../../engine/planner';
import { daysBetween } from '../../domain/dates';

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
  return (
    <main>
      <Hero>
        <Link to="/calendar" style={{ color: '#fff' }}>
          ← Calendar
        </Link>
        <h1 style={{ marginTop: 8 }}>{fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h1>
        <p className="lede">
          {PHASE_LABEL[plan.phase]} · {DAY_LABEL[plan.dayType]}
          {!s.plans[date] && date > today() ? ' · forecast, adapts to your results until that day' : ''}
        </p>
        <p className="lede">
          <Link style={{ color: '#fff' }} to={`/day/${addDays(date, -1)}`}>
            ‹ previous day
          </Link>{' '}
          ·{' '}
          <Link style={{ color: '#fff' }} to={`/day/${addDays(date, 1)}`}>
            next day ›
          </Link>
        </p>
      </Hero>
      <PlanView plan={plan} date={date} canSave={date <= today()} />
      {date >= today() && (
        <div className="row">
          <button onClick={() => toggleRest(date)}>{rest ? 'Plan this day again' : 'Make this a rest day'}</button>
        </div>
      )}
      {date <= today() && <ExtraForm date={date} />}
    </main>
  );
}
