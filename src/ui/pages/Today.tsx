import { useMemo, useState } from 'react';
import type { DayPlan, PlanChange } from '../../domain/types';
import { Link } from 'react-router-dom';
import { addDays, fmtDate, today } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import { lbaWindow, phaseOf, ptBlocks } from '../../engine/phases';
import { planDay } from '../../engine/planner';
import { daySummary, ptStatus } from '../../engine/insights';
import { examAhead, scoresToAsk } from '../../engine/examDay';
import { doneExtras, extraSets } from '../../engine/extra';
import TaskCard from '../components/TaskCard';
import { useStore } from '../../store/useStore';
import { loadAccount } from '../../sync/accountSync';
import { openSignIn } from '../welcome';
import BankStatus from '../components/BankStatus';
import { seasonGreeting } from '../../domain/season';
import { inSeason, useXmas } from '../season';
import Hero from '../components/Hero';
import RestingCard from '../components/RestingCard';
import DayTime from '../components/DayTime';
import DayFocus from '../components/DayFocus';
import TomorrowCard from '../components/TomorrowCard';
import WeekCard from '../components/WeekCard';
import FlightCard, { SetGain } from '../components/FlightCard';
import HadAsk from '../components/HadAsk';
import HolidayAsk from '../components/HolidayAsk';
import StartSmall, { useStartSmall } from '../components/StartSmall';
import { isCatchUpNote, isPtNote, untoldSubjects } from '../../engine/planner';
import DayCard from '../components/DayCard';
import Icon from '../components/Icon';
import PlanView, { SchoolLine } from '../components/PlanView';
import PreviewCard from '../components/PreviewCard';
import PtProgress from '../components/PtProgress';
import EveningLine from '../components/EveningLine';
import Promotion from '../components/Promotion';
import SheetLine, { isEveNote } from '../components/SheetLine';
import ScoreAsk from '../components/ScoreAsk';
import ExamDayCard, { isExamNote } from '../components/ExamDayCard';
import MockCard from '../components/MockCard';
import DayPanel from '../components/DayPanel';
import { cachedForecast, useHour, usePlanner } from '../hooks';
import { MODE_LABEL } from '../labels';
import { taskResult } from '../../domain/taskResult';
import { doneIds, doneOn } from '../../engine/setDone';
import { scoreClass } from '../components/SyncPrompt';

/** All sets done: a few more sets to start on now if you like, each ready to open, time and mark done. */
function MoreToDo({ plan, date, folded }: { plan: DayPlan; date: string; folded?: boolean }) {
  const [unfolded, setUnfolded] = useState(false);
  if (folded && !unfolded)
    return (
      <button type="button" className="link more-sets" onClick={() => setUnfolded(true)}>
        More sets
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
  if (!sets.length && !done.length)
    return (
      <Link className="more-sets" to="/practise">
        Practise a topic of your choice
      </Link>
    );
  const logOf = (id: string) => taskResult(logs, date, id);
  const rows = [...done, ...sets.map((x) => ({ ...x.task, reason: x.why }))];
  const why = new Map(sets.map((x) => [x.task.id, x.why]));
  return (
    <section className="card more-todo">
      <h2>Want to keep going?</h2>
      <p className="sm mut">Everything counts, and the next days adjust.</p>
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
      <div className="row">
        <Link className="btn" to="/practise">
          <Icon name="play" />
          Pick a topic yourself
        </Link>
        <Link to={`/day/${addDays(date, 1)}`}>See tomorrow’s plan</Link>
      </div>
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
    { done: datesSet, text: 'Your course dates and study time', to: '/settings#set-dates' },
    { done: s.exams.some((e) => e.kind === 'lba'), text: 'Your LBA exam days and progress tests', to: '/exams' },
    { done: s.timetable.length > 0, text: 'Import your timetable (calendar link or PDF)', to: '/timetable' },
    { done: Object.keys(s.subjectStatus).length > 0, text: 'Subjects you have already finished', to: '/subjects?view=table' },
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
      {!loadAccount() && (
        <p className="callout">
          <Icon name="cloud" />
          <span>
            <b>Already set up on another device?</b>{' '}
            <button type="button" className="linkish" onClick={openSignIn}>
              Sign in
            </button>{' '}
            and everything comes over.
          </span>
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
  const w = lbaWindow(s, t);
  // the next exam: a progress test as one block over its days, or the LBA as one period
  const lbaP = w ? { name: 'LBA', date: w.start, endDate: w.end } : null;
  const next = [...ptBlocks(s).map((b) => ({ name: b.name, date: b.from, endDate: b.to })), ...(lbaP ? [lbaP] : [])]
    .filter((e) => e.endDate >= t)
    .sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  const doneSet = doneIds(logs, t, plan.tasks);
  const done = plan.tasks.filter((x) => doneSet.has(x.id));
  const left = plan.tasks.filter((x) => !done.includes(x)).reduce((a, x) => a + x.minutes, 0);
  const hr = useHour();
  const usual = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const festive = xmas && inSeason();
  const greet = `${festive ? seasonGreeting(t, usual) : usual}${s.settings.name ? `, ${s.settings.name}` : ''}`;
  const allDone = plan.tasks.length > 0 && done.length === plan.tasks.length;
  // the day's result, once every set is done
  const day = useMemo(() => (allDone ? daySummary(s, t) : null), [allDone, s, t]);
  const { comeback } = useStartSmall(plan, t);
  // exam days and the day before the LBA: only the exam, a light touch and tomorrow; nothing asked, nothing you are behind in
  const calm = ['pt', 'lba', 'eve'].includes(info.phase);
  // before today's exam nothing else asks for you: tomorrow's and the sets wait
  const ahead = calm && examAhead(s, t, hr);
  // nothing to plan with yet: only the first steps, the rest comes with them
  const blank = !logs.length && !plan.tasks.length && !s.timetable.length && !Object.keys(s.subjectStatus).length;
  const addResult = (
    <Link className="btn add-btn" to="/add">
      <Icon name="plus" />
      Add a result
    </Link>
  );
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
            // the figures are in the panel below; the how-to only while the planner is new to you
            logs.length < 10 && 'Open a set to see exactly what to click, then mark it as done.'
          ) : (
            info.phase !== 'pt' &&
            info.phase !== 'lba' &&
            info.phase !== 'after' &&
            (blank ? 'A few steps, then your plan starts.' : 'No sets planned for today.')
          )}
        </p>
      </Hero>

      {!blank && (
        <DayPanel
          plan={plan}
          done={done.length}
          left={left}
          next={next}
          phase={info.phase}
          lba={w?.start}
          scores={!!scoresToAsk(s, t, hr)}
          date={t}
        />
      )}

      <Setup />
      {!blank && <SetGain plan={plan} date={t} />}
      {!blank && <Promotion />}
      {!blank && (
        <div className="today-grid">
          <div className="today-main">
            <div className="today-top">
              <SchoolLine date={t} />
              {!calm && <HadAsk date={t} untold={plan.notes.flatMap(untoldSubjects)} />}
            </div>
            <PlanChanged plan={plan} />
            <ExamDayCard date={t} ahead={ahead} />
            <ScoreAsk date={t} hour={hr} />
            {!ahead && <SheetLine date={t} light={info.phase === 'eve'} />}
            <div className="sets-top">
              <PtProgress date={t} show="running" note={plan.notes.find(isPtNote)} />
              {comeback && <StartSmall plan={plan} date={t} />}
            </div>
            {!comeback && !calm && <EveningLine plan={plan} />}
            <PlanView
              plan={plan}
              date={t}
              canSave
              later={ahead ? 'For tonight' : undefined}
              hideNote={(n) =>
                isExamNote(n) ||
                isEveNote(n) ||
                (!calm && untoldSubjects(n).length > 0) ||
                (!!comeback && isCatchUpNote(n)) ||
                (isPtNote(n) && !!ptStatus(s, t)?.on)
              }
            />
            <MockCard date={t} />
            {!allDone && addResult}
            {allDone ? (
              <>
                {/* a full day's reward stands right under it */}
                <FlightCard plan={plan} date={t} />
                <MoreToDo plan={plan} date={t} />
              </>
            ) : (
              <div className="day-tools">
                {!comeback && !calm && <StartSmall plan={plan} date={t} />}
                <DayTime date={t} folded />
                <DayFocus date={t} folded />
                <MoreToDo plan={plan} date={t} folded />
              </div>
            )}
            {allDone && addResult}
            <PtProgress date={t} show="coming" />
            <HolidayAsk date={t} />
            <PreviewCard date={t} />
          </div>
          <aside className="today-side" aria-label="Tomorrow and this week">
            {!allDone && <FlightCard plan={plan} date={t} />}
            <DayCard date={t} running={!allDone} />
            {!allDone && info.phase !== 'after' && <TomorrowCard date={t} />}
            {!calm && <WeekCard compact running={(!allDone && plan.tasks.length > 0) || info.phase === 'after'} />}
            {!calm && info.phase !== 'after' && <RestingCard plan={plan} />}
          </aside>
        </div>
      )}
      {!blank && logs.length < 10 && (
        <p className="sm mut live-note">
          <Icon name="refresh" />
          <span>
            The plan follows every change by itself: results, exams, timetable, settings and imports. Sets you have done stay as they are.
          </span>
        </p>
      )}
    </main>
  );
}
