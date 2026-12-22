import { useMemo, useState } from 'react';
import type { DayPlan, PlanChange } from '../../domain/types';
import { Link } from 'react-router-dom';
import { addDays, daysBetween, fmtDate, fmtMinutes, today } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import { lbaWindow, phaseOf, ptBlocks } from '../../engine/phases';
import { planDay } from '../../engine/planner';
import { daySummary } from '../../engine/insights';
import { doneExtras, extraSets } from '../../engine/extra';
import TaskCard from '../components/TaskCard';
import { useStore } from '../../store/useStore';
import { loadAccount } from '../../sync/accountSync';
import { accountsAvailable } from '../../sync/firebaseConfig';
import { loadGistConfig } from '../../sync/gistSync';
import BankStatus from '../components/BankStatus';
import { seasonGreeting } from '../../domain/season';
import { inSeason, useXmas } from '../season';
import Hero from '../components/Hero';
import RestingCard from '../components/RestingCard';
import DayTime from '../components/DayTime';
import TomorrowCard from '../components/TomorrowCard';
import WeekCard from '../components/WeekCard';
import MomentumCard from '../components/MomentumCard';
import HolidayAsk from '../components/HolidayAsk';
import StartSmall, { useStartSmall } from '../components/StartSmall';
import { isCatchUpNote } from '../../engine/planner';
import NewBadges from '../components/NewBadges';
import DayCard from '../components/DayCard';
import Icon from '../components/Icon';
import PlanView, { SchoolLine } from '../components/PlanView';
import PreviewCard from '../components/PreviewCard';
import PtProgress from '../components/PtProgress';
import { MiniTimeline } from '../components/TimelineBar';
import { cachedForecast, usePlanner } from '../hooks';
import { DAY_LABEL, MODE_LABEL, PHASE_LABEL } from '../labels';
import { taskResult } from '../../domain/taskResult';
import { doneIds, doneOn } from '../../engine/setDone';
import { PHASE_TIP, TIP } from '../tips';
import { scoreClass } from '../components/SyncPrompt';

/** All sets done: a few more sets to start on now if you like, each ready to open, time and mark done. */
function MoreToDo({ plan, date, folded }: { plan: DayPlan; date: string; folded?: boolean }) {
  const [unfolded, setUnfolded] = useState(false);
  if (folded && !unfolded)
    return (
      <button type="button" className="ghost more-sets" onClick={() => setUnfolded(true)}>
        <Icon name="plus" />
        More sets, beyond today’s plan
      </button>
    );
  return <MoreSets plan={plan} date={date} />;
}

function MoreSets({ plan, date }: { plan: DayPlan; date: string }) {
  const s = usePlanner();
  const logs = useStore((x) => x.logs);
  const done = useMemo(() => doneExtras(logs, date), [logs, date]);
  const sets = useMemo(() => {
    const tomorrow = cachedForecast(s, date, 2)[1]?.plan.tasks ?? [];
    return extraSets(s, date, plan.tasks, done, tomorrow, 3, new Date().getHours());
  }, [s, date, plan, done]);
  const [open, setOpen] = useState<string | null>(null);
  if (!sets.length && !done.length) return null;
  const logOf = (id: string) => taskResult(logs, date, id);
  const rows = [...done, ...sets.map((x) => ({ ...x.task, reason: x.why }))];
  const why = new Map(sets.map((x) => [x.task.id, x.why]));
  return (
    <section className="card more-todo">
      <h2>Want to keep going?</h2>
      <p className="sm mut">Everything you answer counts, and the next days adjust. Open a set for the clicks, then mark it done.</p>
      <ol className="tasks">
        {rows.map((task, i) => (
          <TaskCard
            key={task.id}
            task={task}
            index={i}
            date={date}
            canSave
            log={logOf(task.id)}
            done={doneOn(logs, date, task)}
            next={false}
            open={open === task.id}
            onToggle={() => setOpen(open === task.id ? null : task.id)}
            onSaved={() => setOpen(null)}
            note={why.get(task.id)}
          />
        ))}
      </ol>
      <Link to={`/day/${addDays(date, 1)}`}>See tomorrow’s plan</Link>
    </section>
  );
}

const listOf = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : (xs[0] ?? ''));
const nameOf = (c: PlanChange) =>
  `${SUBJECT[c.subject].short} ${MODE_LABEL[c.mode].toLowerCase()}${c.bank === 'freetas' ? ' (FreeTAS)' : ''}`;

/** When today's plan followed a change: what came in and what went, until you close it. */
function PlanChanged({ plan }: { plan: DayPlan }) {
  const c = plan.changes;
  const key = `atplPlanner.seenChange.${plan.date}`;
  const [closed, setClosed] = useState(() => sessionStorage.getItem(key));
  if (!c || closed === c.at) return null;
  const time = new Date(c.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const parts = [
    c.added.length ? `${listOf(c.added.map(nameOf))} added` : '',
    c.removed.length ? `${listOf(c.removed.map(nameOf))} out` : '',
  ].filter(Boolean);
  return (
    <p className="callout plan-changed" role="status">
      <Icon name="refresh" />
      <span>
        <b>Plan updated at {time}</b> after a change: {parts.join('; ')}.
      </span>
      <button
        type="button"
        className="ghost sm"
        aria-label="Close"
        onClick={() => {
          sessionStorage.setItem(key, c.at);
          setClosed(c.at);
        }}
      >
        OK
      </button>
    </p>
  );
}

function Setup() {
  const s = usePlanner();
  const changed = useStore((x) => x.changed);
  // a nickname alone (from the welcome window) does not set the dates; set up before changes were tracked: name and exams
  const datesSet =
    !!(changed?.['settings.courseEnd'] || changed?.['settings.planStart'] || changed?.['settings.dayProfiles']) ||
    (s.settings.name !== '' && (!changed || s.exams.some((e) => e.kind === 'lba')));
  const steps = [
    { done: datesSet, text: 'Your course dates and study time', to: '/settings' },
    { done: s.exams.some((e) => e.kind === 'lba'), text: 'Your LBA exam days and progress tests', to: '/exams' },
    { done: s.timetable.length > 0, text: 'Import your timetable (calendar link or PDF)', to: '/timetable' },
    { done: Object.keys(s.subjectStatus).length > 0, text: 'Subjects you have already finished', to: '/subjects' },
  ];
  const done = steps.filter((x) => x.done).length;
  if (done === steps.length) return null;
  return (
    <section className="card setup">
      <div className="shd">
        <h2>Set up your planner</h2>
        <span className="sm mut">
          {done} of {steps.length} done
        </span>
      </div>
      {!loadGistConfig() && !loadAccount() && (
        <p className="callout">
          <Icon name="cloud" />
          {accountsAvailable() ? (
            <span>
              <b>Already set up on another device?</b> <Link to="/settings">Sign in</Link> under Setup › Your account and everything comes
              over: dates, timetable, results and settings. New here? Signing in keeps your planner on all your devices.
            </span>
          ) : (
            <span>
              <b>Already set up on another device?</b> Connect <Link to="/settings">sync</Link> with your GitHub token and everything comes
              over: dates, timetable, results and settings. No need to set it up again.
            </span>
          )}
        </p>
      )}
      <div className="progress" aria-hidden="true">
        <i style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol>
        {steps.map((x, i) => (
          <li key={x.to} className={x.done ? 'done' : ''}>
            <Link to={x.to}>
              <span className="dot">{x.done ? <Icon name="check" className="icon" /> : i + 1}</span>
              <span className="txt">{x.text}</span>
            </Link>
          </li>
        ))}
      </ol>
      <p className="sm mut" style={{ marginTop: 8 }}>
        New here? The <Link to="/guide">guide</Link> explains every step, the browser extension and sync with your iPad.
      </p>
    </section>
  );
}

export default function Today() {
  const xmas = useXmas();
  const logs = useStore((s) => s.logs);
  const s = usePlanner();
  const t = today();
  const plan = s.plans[t] ?? planDay(t, s, [], t);
  const info = phaseOf(t, s);
  const w = lbaWindow(s);
  // the next exam: a progress test as one block over its days, or the LBA as one period
  const lbaP = w ? { name: 'LBA', date: w.start, endDate: w.end } : null;
  const next = [...ptBlocks(s).map((b) => ({ name: b.name, date: b.from, endDate: b.to })), ...(lbaP ? [lbaP] : [])]
    .filter((e) => e.endDate >= t)
    .sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  const doneSet = doneIds(logs, t, plan.tasks);
  const done = plan.tasks.filter((x) => doneSet.has(x.id));
  const total = plan.tasks.reduce((a, x) => a + x.minutes, 0);
  const left = plan.tasks.filter((x) => !done.includes(x)).reduce((a, x) => a + x.minutes, 0);
  const hr = new Date().getHours();
  const usual = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const festive = xmas && inSeason();
  const greet = `${festive ? seasonGreeting(t, usual) : usual}${s.settings.name ? `, ${s.settings.name}` : ''}`;
  const allDone = plan.tasks.length > 0 && done.length === plan.tasks.length;
  // the day's result, once every set is done
  const day = useMemo(() => (allDone ? daySummary(s, t) : null), [allDone, s, t]);
  const { comeback } = useStartSmall(plan, t);
  return (
    <main>
      <Hero>
        <div className="hero-top">
          <span className="eyebrow">{fmtDate(t, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <BankStatus />
        </div>
        <h1>
          {greet}
          {festive && (
            <span className="xmas-tree" aria-hidden="true">
              {' '}
              🎄
            </span>
          )}
        </h1>
        <p className="lede">
          {allDone ? (
            <span className="all-done">
              <span className="all-done-check" aria-hidden="true">
                <Icon name="check" />
              </span>
              <span>
                <b>All sets done for today.</b>
                {day && day.questions > 0 && (
                  <>
                    {' '}
                    <span className="nw">{day.questions.toLocaleString('en-GB')} questions</span>
                    {day.avg != null && (
                      <>
                        {' '}
                        at <b className={scoreClass(day.avg)}>{day.avg} %</b>
                      </>
                    )}
                    .
                  </>
                )}{' '}
                Well done.
              </span>
            </span>
          ) : plan.tasks.length ? (
            <>
              Today: <b>{plan.tasks.length} sets</b>, about <b>{fmtMinutes(total)}</b>.
              {/* the how-to only while the planner is new to you */}
              {logs.length < 10 && ' Open a set to see exactly what to click, then mark it as done.'}
            </>
          ) : (
            'No sets planned for today.'
          )}
        </p>
      </Hero>

      <div className="stats">
        <div className="stat">
          <span data-tip={TIP.progressToday}>Progress today</span>
          <b>
            {done.length} / {plan.tasks.length} sets
          </b>
          <div className="progress" aria-hidden="true">
            <i style={{ width: `${plan.tasks.length ? (done.length / plan.tasks.length) * 100 : 0}%` }} />
          </div>
        </div>
        <div className="stat">
          <span data-tip={TIP.timeLeft}>Time left</span>
          <b>{fmtMinutes(left)}</b>
          <small>
            {DAY_LABEL[plan.dayType]}, {fmtMinutes(plan.minutesAvailable + (plan.catchUp ?? 0))} planned
          </small>
        </div>
        <Link className="stat stat-link" to="/exams">
          <span data-tip={TIP.nextExam}>Next exam</span>
          <b>
            {next
              ? daysBetween(t, next.date) <= 0
                ? 'Today'
                : daysBetween(t, next.date) === 1
                  ? 'Tomorrow'
                  : `${daysBetween(t, next.date)} days`
              : '–'}
          </b>
          <small>
            {next
              ? `${next.name}, ${fmtDate(next.date)}${next.endDate !== next.date ? ` – ${fmtDate(next.endDate)}` : ''}`
              : 'Add your exams'}
          </small>
        </Link>
        <Link className="stat stat-link" to="/calendar">
          <span data-tip={TIP.phase}>Phase</span>
          <b data-tip={PHASE_TIP[info.phase]}>{PHASE_LABEL[info.phase]}</b>
          <MiniTimeline state={s} />
          <small>{w && daysBetween(t, w.start) > 0 ? `${daysBetween(t, w.start)} days to the LBA` : ' '}</small>
        </Link>
      </div>

      <NewBadges />
      <StartSmall plan={plan} date={t} />
      <HolidayAsk date={t} />
      <Setup />
      <SchoolLine date={t} />
      <PtProgress date={t} />
      <PlanChanged plan={plan} />
      <PlanView plan={plan} date={t} canSave hideNote={comeback ? isCatchUpNote : undefined} />
      {!allDone && <DayTime date={t} folded />}
      <MoreToDo key={String(allDone)} plan={plan} date={t} folded={!allDone} />
      <PreviewCard date={t} />
      <RestingCard plan={plan} />
      {!allDone && <TomorrowCard date={t} />}
      <DayCard date={t} />
      <WeekCard compact />
      <MomentumCard />

      <Link className="btn big add-btn" to="/add">
        <Icon name="plus" />
        Add a result
      </Link>
      <p className="sm mut live-note">
        <Icon name="refresh" />
        <span>
          The plan follows every change by itself: results, exams, timetable, settings and imports. Sets you have done stay as they are.
        </span>
      </p>
    </main>
  );
}
