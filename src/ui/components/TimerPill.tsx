import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { today } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import type { SubjectCode } from '../../domain/types';
import { EXTRA_PREFIX } from '../../engine/extra';
import { practiseOf } from '../../engine/practise';
import { usePlanner } from '../hooks';
import { clock, elapsedMs, useTimer } from '../timer';
import Icon from './Icon';

/** The subject of the timed set: from the day's plan, or from the id of an extra set. */
function subjectOf(plans: ReturnType<typeof usePlanner>['plans'], date: string, taskId: string): SubjectCode | undefined {
  const t = plans[date]?.tasks.find((x) => x.id === taskId);
  if (t) return t.subject;
  if (taskId.startsWith(EXTRA_PREFIX)) {
    const code = taskId.split('-').find((p) => p in SUBJECT);
    return code as SubjectCode | undefined;
  }
  return undefined;
}

/**
 * While a set timer runs, a small pill on every other page shows it, so the time is never out of sight.
 * Tapping it goes back to the set.
 */
export default function TimerPill() {
  const timer = useTimer((s) => s.timer);
  const plans = usePlanner().plans;
  const { pathname, search } = useLocation();
  const [now, setNow] = useState(() => Date.now());
  // a set you picked yourself is timed on its own page
  const own = timer ? practiseOf(timer.taskId) : undefined;
  const home = !timer
    ? ''
    : own
      ? `/practise?topic=${own.topic}&kind=${own.kind}${own.bank === 'freetas' ? '&bank=freetas' : ''}`
      : timer.date === today()
        ? '/'
        : `/day/${timer.date}`;
  const here = own ? pathname === '/practise' && search.includes(`topic=${own.topic}`) : pathname === home;
  const shown = !!timer && !here;
  useEffect(() => {
    if (!shown || timer?.paused) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [shown, timer?.paused]);
  if (!timer || !shown) return null;
  const code = subjectOf(plans, timer.date, timer.taskId);
  const state = timer.breakUntil != null ? 'Break' : timer.paused ? 'Paused' : null;
  return (
    <Link className={`timer-pill${state ? ' idle' : ''}`} to={home} aria-label="Back to the timed set">
      <Icon name="timer" />
      <b>{clock(elapsedMs(timer, now))}</b>
      {state && <span>{state}</span>}
      {code && <span>{SUBJECT[code].short}</span>}
    </Link>
  );
}
