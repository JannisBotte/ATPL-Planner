import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { daysBetween, fmtDate, fmtMinutes, today } from '../../domain/dates';
import { SUBJECTS } from '../../domain/syllabus';
import { lbaWindow, phaseOf } from '../../engine/phases';
import { planDay } from '../../engine/planner';
import { useStore } from '../../store/useStore';
import ExtraForm from '../components/ExtraForm';
import Hero from '../components/Hero';
import PlanView from '../components/PlanView';
import { usePlanner } from '../hooks';
import { DAY_LABEL, PHASE_LABEL } from '../labels';

function Onboarding() {
  const s = usePlanner();
  const steps = [
    { done: s.exams.some((e) => e.kind === 'lba'), text: 'Add your LBA exam days and progress tests', to: '/exams' },
    { done: Object.keys(s.subjectStatus).length > 0, text: 'Mark the subjects you have finished or have in class', to: '/subjects' },
    { done: s.timetable.length > 0, text: 'Add your lessons (or let the extension read them from FreeTAS)', to: '/timetable' },
    { done: s.settings.name !== '', text: 'Set your study time per day and your ATPLQ filters', to: '/settings' },
  ];
  if (steps.every((x) => x.done)) return null;
  return (
    <section className="card">
      <h2>Set up your planner</h2>
      <p className="sm mut">
        New here? The <Link to="/guide">guide</Link> explains every step, the browser extension and sync with your iPad.
      </p>
      <ol>
        {steps.map((x) => (
          <li key={x.to} className={x.done ? 'mut' : ''}>
            {x.done ? '✓ ' : ''}
            <Link to={x.to}>{x.text}</Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function Today() {
  const freeze = useStore((s) => s.freezeToday);
  const rebuild = useStore((s) => s.rebuildToday);
  const s = usePlanner();
  const t = today();
  useEffect(() => freeze(), [freeze]);
  const plan = s.plans[t] ?? planDay(t, s);
  const info = phaseOf(t, s);
  const w = lbaWindow(s);
  const next = s.exams.filter((e) => e.endDate >= t).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  const total = plan.tasks.reduce((a, x) => a + x.questions, 0);
  const hr = new Date().getHours();
  return (
    <main>
      <Hero>
        <p className="lede" style={{ marginTop: 0 }}>
          {hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening'}
          {s.settings.name ? `, ${s.settings.name}` : ''} · {fmtDate(t, { weekday: 'long', day: 'numeric', month: 'long' })}
        </p>
        <h1>
          {w ? (daysBetween(t, w.start) > 0 ? `${daysBetween(t, w.start)} days to the LBA` : PHASE_LABEL[info.phase]) : 'Your ATPL plan'}
        </h1>
        <p className="lede">
          {plan.tasks.length ? (
            <>
              Today:{' '}
              <b>
                {total} questions in {plan.tasks.length} sets
              </b>
              , about {fmtMinutes(plan.tasks.reduce((a, x) => a + x.minutes, 0))} ({PHASE_LABEL[plan.phase]}, {DAY_LABEL[plan.dayType]}).
            </>
          ) : (
            PHASE_LABEL[plan.phase]
          )}
          {next ? ` Next exam: ${next.name}, ${fmtDate(next.date)} (in ${daysBetween(t, next.date)} days).` : ''}
        </p>
      </Hero>
      <Onboarding />
      <PlanView plan={plan} date={t} canSave />
      <div className="row">
        <button onClick={rebuild}>Rebuild today’s plan</button>
        <span className="sm mut">Today’s plan is fixed in the morning. Rebuild it after changing exams, subjects or results.</span>
      </div>
      {SUBJECTS.length > 0 && <ExtraForm date={t} />}
    </main>
  );
}
