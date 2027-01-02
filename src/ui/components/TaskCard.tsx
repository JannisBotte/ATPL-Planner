import { DAY_PART_HOURS, DAY_PART_LABEL } from '../../engine/habits';
import PaceLine from './PaceLine';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtMinutes } from '../../domain/dates';
import { SUBJECT, examTime, topicById } from '../../domain/syllabus';
import type { ISODate, ResultLog, Task } from '../../domain/types';
import { useStore } from '../../store/useStore';
import { BANK_LABEL, MODE_LABEL, topicSpans } from '../labels';
import Icon from './Icon';
import { isApple, standalone } from '../push';
import { offerUndo } from '../undo';
import { replacedBy } from '../../engine/results';
import TopicNotes from './TopicNotes';
import Unfold from './Unfold';
import { mixWhy } from '../../engine/reviewMix';
import { roundsOf } from '../../engine/rounds';
import { isMarkStep, placeMarks } from '../../engine/bookmarks';
import { questionsNow } from '../../engine/openQuestions';
import { useQuestions } from '../../sync/questions';
import { bookmarkNames, markSteps, preparedSet, quickLine, stepsAfter, testParts, type Part, twoTests } from '../../engine/clickpath';
import { otherScreen, sendSet, useLink } from '../link';
import { PREPARE_SINCE, PREPARE_TYPE } from '../../shared/schema';
import { encodeSet } from '../../shared/prepareCode';
import { compareVersions, useExtensionInfo } from '../version';

/** On a phone the reason waits behind a line, so the steps and the save form stay close. */
import { BANK_TIP, MODE_TIP, TIP } from '../tips';
import { BREAK_MIN, breakDue, clock, elapsedMs, goalReached, minutesOf, useTimer } from '../timer';

interface Props {
  task: Task;
  index: number;
  date: ISODate;
  log?: ResultLog;
  /** The set is done (see setDone); without it, any result counts as done. */
  done?: boolean;
  canSave: boolean;
  open: boolean;
  next: boolean;
  /** Folds the set; without it the set stays open. */
  onToggle?: () => void;
  onSaved: () => void;
  /** A short line under the title, shown folded too (e.g. why an extra set is suggested). */
  note?: string;
}

/** Ticks once a second while it is shown and the timer runs. */
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [on]);
  return now;
}

export const BANK_URL = { atplq: 'https://app.atplquestions.com/', freetas: 'https://freetas.ai.studio/' } as const;

/** The test after the results so far: the first, after the bookmarks the first without them, after that the last. */
const nextPart = (parts: Part[], started: boolean, marked?: boolean): Part => {
  const own = parts.filter((p) => p);
  return started ? own[own.length - 1] : marked ? own[0] : parts[0];
};

/** Which test of a set to prepare next, kept for the browser session. A new key starts afresh. */
function usePart(key: string, parts: Part[], first: Part): [Part, (p: Part) => void] {
  const [picked, setPicked] = useState<{ key: string; part: Part } | null>(null);
  const kept = picked?.key === key ? picked.part : sessionStorage.getItem(key);
  return [
    parts.find((p) => String(p) === String(kept)) ?? first,
    (p) => {
      sessionStorage.setItem(key, String(p));
      setPicked({ key, part: p });
    },
  ];
}

/** Whether the extension or the Safari script can fill in ATPLQ's New Test form for this set. */
function useCanPrepare(task: Task) {
  const ext = useExtensionInfo((x) => x.version);
  const script = useStore((x) => x.settings.safariScript);
  const atplq = task.bank === 'atplq';
  const viaExt = atplq && !!ext && compareVersions(ext, PREPARE_SINCE) >= 0;
  // the Home Screen app cannot see the Safari script, so there the set travels in the link
  const viaLink = atplq && !viaExt && !!script && isApple() && standalone();
  return { viaExt, viaLink, canPrepare: viaExt || viaLink };
}

/** The set at a glance and one tap into the bank. The timer is yours to start, once you begin. */
function GoBar({
  task: whole,
  date,
  answered,
  marked,
}: {
  task: Task;
  date: string;
  /** Questions answered so far, once a result is in. */ answered?: number;
  /** So far only the bookmarks were done. */
  marked?: boolean;
}) {
  const started = answered != null && !marked;
  const settings = useStore((x) => x.settings);
  const review = twoTests(whole);
  // a long set is prepared round by round
  const rounds = review ? null : roundsOf(whole);
  const task = rounds ? { ...whole, questions: Math.max(5, Math.min(rounds.each, whole.questions - (answered ?? 0))) } : whole;
  const parts = testParts(whole).map((x) => x.part);
  const names = bookmarkNames(whole, settings);
  // a result that came in moves on to the test after it, also while this is on screen and whatever was picked before
  const after = nextPart(parts, started, marked);
  const [part, setPart] = usePart(`atplPlanner.test:${date}:${task.id}${started ? ':started' : marked ? ':marked' : ''}`, parts, after);
  const at = parts.indexOf(part);
  // until the results are in, you can say how many questions you had so far, so the last test gets the rest
  const firstKey = `atplPlanner.first:${date}:${task.id}`;
  const [typed, setTyped] = useState(() => sessionStorage.getItem(firstKey) ?? '');
  const type = (v: string) => {
    sessionStorage.setItem(firstKey, v);
    setTyped(v);
  };
  const first = started || typed === '' ? answered : Math.max(answered ?? 0, Math.round(+typed || 0));
  const local = useCanPrepare(task);
  const { viaLink } = local;
  // ATPLQ is open on another of your devices: the set goes there
  const here = useExtensionInfo((x) => x.linked?.id);
  const other = useLink((x) => otherScreen(x.screens, here));
  const screen = task.bank === 'atplq' ? other : null;
  const canPrepare = local.canPrepare || !!screen;
  const sent = useLink((x) => x.sent);
  const [sentId, setSentId] = useState('');
  const mine = sent && sent.id === sentId ? sent : null;
  const [state, setState] = useState<'' | 'sent' | 'error' | 'reload' | 'link' | 'other'>('');
  const [link, setLink] = useState('');
  const offerSafari = task.bank === 'atplq' && !canPrepare && isApple();
  const openLink = (part: Part) => {
    const path = `app.atplquestions.com/test#atplp=${encodeSet(preparedSet(task, settings, Date.now(), part, first))}`;
    setLink(`https://${path}`);
    setState('link');
    setDone(part);
    // Safari itself, not the small window a Home Screen app opens (iOS 17 and later)
    location.href = `x-safari-https://${path}`;
  };
  // the test just prepared, so the hint can say what comes next; the button moves on
  const [done, setDoneState] = useState<Part | null>(null);
  const setDone = (p: Part) => {
    setDoneState(p);
    const next = parts[parts.indexOf(p) + 1];
    if (next) setPart(next);
  };
  const prepareThere = (part: Part) => {
    if (!screen) return;
    sendSet(screen, preparedSet(task, settings, Date.now(), part, first));
    setSentId(useLink.getState().sent?.id ?? '');
    setState('other');
    setDone(part);
  };
  const prepare = (part: Part) => {
    if (viaLink) return openLink(part);
    // no answer at all: the extension was updated or restarted since this page loaded
    const silent = window.setTimeout(() => {
      window.removeEventListener('message', onReply);
      setState('reload');
    }, 4000);
    const onReply = (ev: MessageEvent) => {
      if (ev.source !== window || ev.data?.type !== `${PREPARE_TYPE}/reply`) return;
      window.removeEventListener('message', onReply);
      window.clearTimeout(silent);
      setState(ev.data.ok ? 'sent' : ev.data.error === 'reload' || /context invalidated/i.test(ev.data.error ?? '') ? 'reload' : 'error');
      if (ev.data.ok) setDone(part);
    };
    window.addEventListener('message', onReply);
    window.postMessage({ type: PREPARE_TYPE, set: preparedSet(task, settings, Date.now(), part, first) }, location.origin);
  };
  const doneAt = done == null ? -1 : parts.indexOf(done);
  const waits = done === 0 ? answered == null : !started;
  const then =
    waits && doneAt >= 0 && parts[doneAt + 1] ? ` When test ${doneAt + 1} is finished, come back and prepare test ${doneAt + 2}.` : '';
  const count = preparedSet(task, settings, 0, part, first).questions;
  const what =
    part === 0
      ? 'bookmarks'
      : part === 2
        ? `${count} new`
        : part === 3
          ? `${count} you had before`
          : review
            ? 'wrong answers'
            : `${count} questions`;
  return (
    <div className="go-bar">
      {canPrepare && (
        <button type="button" className="pri go-prepare" onClick={() => (screen ? prepareThere : prepare)(part)}>
          <Icon name="plane" />
          {parts.length > 1
            ? `Prepare test ${at + 1} of ${parts.length}: ${what}`
            : rounds
              ? `Prepare a round: ${task.questions} questions`
              : review
                ? `Prepare in ATPLQ: ${what}`
                : 'Prepare in ATPLQ'}
        </button>
      )}
      {screen && (
        <span className="sm go-screen">
          Goes to <b>{screen.name}</b>.
          {local.canPrepare && (
            <>
              {' '}
              <button type="button" className="link" onClick={() => prepare(part)}>
                Prepare here instead
              </button>
            </>
          )}
        </span>
      )}
      {canPrepare && parts.length > 1 && (
        <button
          type="button"
          className="link sm go-part"
          onClick={() => {
            if (at === parts.length - 1) return setPart(parts[at - 1]);
            if (part === 1 && first == null) type('0');
            setPart(parts[at + 1]);
          }}
        >
          {at === parts.length - 1 ? `Back to test ${at}` : `No ${part === 0 ? 'bookmarks' : 'wrong answers'}? Go to test ${at + 2}`}
        </button>
      )}
      {parts.length > 1 && part > 1 && !started && (
        <label className="sm go-first">
          Questions done so far
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={999}
            value={typed}
            placeholder={answered ? String(answered) : '?'}
            onChange={(e) => type(e.target.value)}
          />
        </label>
      )}
      <a className={`btn ${canPrepare ? 'ghost' : 'pri'} go-open`} href={BANK_URL[task.bank]} target="_blank" rel="noopener noreferrer">
        Open {BANK_LABEL[task.bank]}
        <span aria-hidden="true">↗</span>
      </a>
      {offerSafari && (
        <Link className="sm go-safari" to="/settings#set-ios">
          Have it filled in for you
        </Link>
      )}
      {/* a guess you saved yourself is not counted, so nothing plans it: one tap when you want them */}
      {canPrepare && names && review && !parts.includes(0) && answered == null && (
        <button type="button" className="link sm" onClick={() => (screen ? prepareThere : prepare)(0)}>
          Bookmarks here too?
        </button>
      )}
      {state && (
        <span
          className={`sm go-state ${state === 'error' || state === 'reload' || (state === 'other' && mine?.state === 'lost') ? 'error' : ''}`}
          role="status"
        >
          {state === 'sent' ? (
            `ATPLQ opens with the form filled in. Check it, click Start Test, and start the timer here when you begin.${then}`
          ) : state === 'other' ? (
            !mine || mine.state === 'sending' ? (
              `Sending it to ${mine?.to.name ?? 'your other device'}…`
            ) : mine.state === 'taken' ? (
              `${mine.to.name} fills in the form. Check it there, tap Start Test, and start the timer here when you begin.${
                then || ' The result comes back here by itself.'
              }`
            ) : (
              `${mine.to.name} did not answer. Is ATPLQ open there, in front, with internet? Then press Prepare again.`
            )
          ) : state === 'link' ? (
            <>
              ATPLQ opens in Safari with the form filled in. Nothing opened?{' '}
              <a href={link} target="_blank" rel="noopener noreferrer">
                Open it here
              </a>{' '}
              and tap the compass to move it to Safari.
            </>
          ) : state === 'reload' ? (
            <>
              The extension did not answer: it was updated or restarted since this page opened.{' '}
              <button type="button" className="sm" onClick={() => location.reload()}>
                Reload the planner
              </button>{' '}
              and press Prepare again.
            </>
          ) : (
            'The extension did not answer. Use Open ATPLQ instead.'
          )}
        </span>
      )}
      {/* only where the steps are folded: open, they say the same */}
      {canPrepare && (
        <span className="go-line" aria-label="This set at a glance" data-tip={TIP.quickLine}>
          {quickLine(task).map((x, i) => (
            <b key={i} className={i === 0 ? 'go-sub' : undefined}>
              {x}
            </b>
          ))}
        </span>
      )}
    </div>
  );
}

/** Start, pause and resume a timer for this set; its minutes go into the result when you mark it done. */
function TimerRow({ date, taskId, exam }: { date: string; taskId: string; exam?: number }) {
  const { timer, start, pause, resume, stop, takeBreak, skipBreak, keepGoing } = useTimer();
  const every = useStore((s) => s.settings.timerBreaks ?? 50);
  const mine = timer && timer.date === date && timer.taskId === taskId ? timer : null;
  const onBreak = mine?.breakUntil != null;
  const now = useNow(!!mine && (!mine.paused || onBreak));
  if (!mine)
    return (
      <div className="timer-row">
        <button type="button" className="tool" title="Its minutes go into the result" onClick={() => start(date, taskId, exam)}>
          <Icon name="timer" />
          {exam ? `Start the ${exam} min` : 'Start timer'}
        </button>
        {timer && <span className="sm mut">Stops the timer of your other set.</span>}
      </div>
    );
  if (onBreak) {
    const left = mine.breakUntil! - now;
    return (
      <div className="timer-row on break" role="timer" aria-live="off">
        <span className="timer-clock">
          <Icon name="pause" />
          {left > 0 ? `Break ${clock(left)}` : 'Break over'}
        </span>
        <button type="button" className={left > 0 ? '' : 'pri'} onClick={resume}>
          <Icon name="play" />
          Back to it
        </button>
        <span className="sm mut timer-note">{clock(elapsedMs(mine, now))} studied so far; the break does not count.</span>
      </div>
    );
  }
  const due = every > 0 && breakDue(mine, now, every);
  const len = every > 0 ? BREAK_MIN[every as 25 | 50] : 0;
  return (
    <div className={`timer-row on${mine.paused ? ' paused' : ''}`} role="timer" aria-live="off">
      <span className="timer-clock">
        <Icon name="timer" />
        {clock(elapsedMs(mine, now))}
      </span>
      {mine.paused ? (
        <button type="button" onClick={resume}>
          <Icon name="play" />
          Resume
        </button>
      ) : (
        <button type="button" onClick={pause}>
          <Icon name="pause" />
          Pause
        </button>
      )}
      <button type="button" className="ghost" onClick={stop}>
        Reset
      </button>
      {mine.goalMin != null &&
        (goalReached(mine, now) ? (
          <div className="timer-due goal" role="status">
            <span>
              {exam === mine.goalMin ? (
                <>
                  <b>Time’s up.</b> In the exam you would hand in now. Finish the open questions, then read the explanations.
                </>
              ) : (
                <>
                  <b>{mine.goalMin} minutes done.</b> Today counts. Stop here and enter what you did, or keep going.
                </>
              )}
            </span>
            <button type="button" className="pri" onClick={keepGoing}>
              Keep going
            </button>
          </div>
        ) : (
          <span className="sm mut timer-note">
            {exam === mine.goalMin ? 'Exam pace' : `Just ${mine.goalMin} minutes`}:{' '}
            {Math.max(1, Math.ceil((mine.goalMin * 60000 - elapsedMs(mine, now)) / 60000))} min to go
          </span>
        ))}
      {due && (
        <div className="timer-due" role="status">
          <span>
            {every} min of focus. Time for a {len} min break.
          </span>
          <button type="button" className="pri" onClick={() => takeBreak(len)}>
            Take a break
          </button>
          <button type="button" className="link" onClick={skipBreak}>
            Skip
          </button>
        </div>
      )}
    </div>
  );
}

/** The running time in the head of a closed set. */
function TimerChip({ date, taskId }: { date: string; taskId: string }) {
  const timer = useTimer((s) => s.timer);
  const mine = timer && timer.date === date && timer.taskId === taskId ? timer : null;
  const onBreak = mine?.breakUntil != null;
  const now = useNow(!!mine && (!mine.paused || onBreak));
  if (!mine) return null;
  if (onBreak)
    return <span className="tag timer-tag paused">{mine.breakUntil! > now ? `Break ${clock(mine.breakUntil! - now)}` : 'Break over'}</span>;
  return (
    <span className={`tag timer-tag${mine.paused ? ' paused' : ''}`}>
      {mine.paused ? 'Paused' : 'Timer'} {clock(elapsedMs(mine, now))}
    </span>
  );
}

export default function TaskCard({ task, index, date, log, done, canSave, open, next, onToggle, onSaved, note }: Props) {
  const addLog = useStore((s) => s.addLog);
  const finished = done ?? !!log;
  // started, not done: one test of two read, or a test stopped early
  const started = !!log && !finished;
  const kept = finished ? log : undefined;
  const rounds = finished ? null : roundsOf(task);
  // a long set is saved round by round: the next one, or what is left
  const roundSize = (answered: number) => String(rounds ? Math.max(1, Math.min(rounds.each, task.questions - answered)) : task.questions);
  // what you typed; until then the fields follow the set and its result, also when those change while the card is there
  const [typed, setTyped] = useState<{ n?: string; pct?: string; min?: string }>({});
  const n = typed.n ?? (kept ? String(kept.questions) : roundSize(log?.questions ?? 0));
  const pct = typed.pct ?? (kept?.pct != null ? String(kept.pct) : '');
  const min = typed.min ?? (kept?.minutes ? String(kept.minutes) : '');
  const sub = SUBJECT[task.subject];
  const { canPrepare } = useCanPrepare(task);
  const settings = useStore((s) => s.settings);
  // the button fills the test in: its steps fold away
  const folded = canPrepare && !finished;
  const timerOn = useTimer((x) => !!x.timer && x.timer.date === date && x.timer.taskId === task.id);
  const preview = task.mode === 'preview';
  const where = task.topics.length
    ? topicSpans(task.topics).map((t, i) => (
        <span key={t}>
          {i > 0 && ', '}
          <span className="nw">{t}</span>
        </span>
      ))
    : 'all topics';

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const q = Math.max(0, Math.round(+n || 0));
    if (!q) return;
    // the timer of this set gives the minutes when none are typed, and stops
    const t = useTimer.getState().timer;
    const timed = t && t.date === date && t.taskId === task.id ? minutesOf(elapsedMs(t, Date.now())) : undefined;
    if (timed) useTimer.getState().stop();
    const last = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'last';
    const round = rounds ? { round: true, ...(last ? { closed: true } : {}) } : {};
    const before = replacedBy(useStore.getState().logs, { taskId: task.id, date, ...round });
    const id = addLog({
      date,
      bank: task.bank,
      subject: task.subject,
      topics: task.topics,
      subtopics: task.subtopics,
      mode: task.mode,
      questions: q,
      pct: preview || pct === '' ? undefined : Math.max(0, Math.min(100, +pct)),
      minutes: min === '' ? timed : Math.max(1, +min),
      taskId: task.id,
      source: 'manual',
      ...round,
    });
    setTyped({});
    offerUndo(finished ? 'Result changed.' : rounds && !last ? `${sub.short} round saved.` : `${sub.short} set marked as done.`, () => {
      const { removeLogs, restoreLogs } = useStore.getState();
      removeLogs([id]);
      restoreLogs(before);
    });
    onSaved();
  };

  const id = `task-${task.id}-${date}`;
  const Head = onToggle ? 'button' : 'div';
  // the bookmarks have a line of their own, with the names you use now
  const ladder = useQuestions((x) => x.ladder);
  const now = questionsNow(ladder);
  const marks = markSteps(task, settings, now);
  const parts = testParts(task).map((x) => x.part);
  const plain = task.steps.filter((x) => !isMarkStep(x));
  const withLink = (x: string, says = x) => (
    <>
      {says}{' '}
      {x === marks.at(-1) && (
        <Link to="/guide#bookmarks" className="mark-how">
          How it works
        </Link>
      )}
    </>
  );
  const shown = started && log && !log.marked && twoTests(task) ? stepsAfter(task, plain, log.questions) : plain;
  // a test you have done is no longer a step to take
  const doneTests = started && log && parts.length > 1 ? parts.indexOf(nextPart(parts, !log.marked, log.marked)) : 0;
  const ticked = (s: string) => +(/^Test (\d) · /.exec(s)?.[1] ?? 9) <= doneTests;
  const steps = (
    <ol className="steps">
      {(folded ? shown : placeMarks(shown, marks)).map((s, i) => (
        <li key={i} className={ticked(s) ? 'done' : undefined}>
          <span>
            {marks.includes(s) ? withLink(s) : s}
            {ticked(s) && <span className="unseen"> (done)</span>}
          </span>
        </li>
      ))}
    </ol>
  );
  const mix = mixWhy(task, testParts(task));
  const why = (
    <p className="why">
      <b>Why today:</b> {task.reason}
      {mix && (
        <>
          {' '}
          <b>Why these tests:</b> {mix}.
        </>
      )}
      {task.when && (
        <>
          {' '}
          <b>When:</b> {DAY_PART_LABEL[task.when].toLowerCase()} ({DAY_PART_HOURS[task.when]}), learned from when you score best.
        </>
      )}
      {!task.timed && <PaceLine task={task} />}
    </p>
  );
  // a long set by its rounds: four of an hour are easier to start than one of four hours
  const time = rounds ? `${rounds.rounds} × ${fmtMinutes(Math.round(task.minutes / rounds.rounds / 5) * 5)}` : fmtMinutes(task.minutes);
  return (
    <li className={`task m-${task.mode}${finished ? ' done' : ''}${started ? ' started' : ''}${next ? ' next' : ''}`}>
      <Head className="task-head" {...(onToggle ? { 'aria-expanded': open, 'aria-controls': id, onClick: onToggle } : {})}>
        <span className="num" aria-hidden="true">
          {finished ? <Icon name="check" /> : index + 1}
        </span>
        <span className="task-title">
          <span className="tags">
            <span className="tag" data-tip={MODE_TIP[task.mode]}>
              {MODE_LABEL[task.mode]}
            </span>
            <span className="tag bank" data-tip={BANK_TIP[task.bank]}>
              {BANK_LABEL[task.bank]}
            </span>
            {task.timed && <span className="tag">Exam pace</span>}
            {task.when && (
              <span className="tag when" title={`Planned for the ${DAY_PART_LABEL[task.when].toLowerCase()}, ${DAY_PART_HOURS[task.when]}`}>
                {DAY_PART_LABEL[task.when]}
              </span>
            )}
            {!finished && <TimerChip date={date} taskId={task.id} />}
            {next && (
              <span className="tag" style={{ ['--mc' as string]: 'var(--accent)' }}>
                Up next
              </span>
            )}
          </span>
          <h3>
            {sub.name}{' '}
            <span className="mut sm">
              · {where}
              {/* one topic: its name too, so a folded set says what it is about */}
              {task.topics.length === 1 && ` ${topicById(task.topics[0])?.topic.title ?? ''}`}
            </span>
          </h3>
          <span className="task-qm">
            <b>{task.questions} questions</b> · {time}
          </span>
          {note && !log && <span className="task-note sm mut">{note}</span>}
          {started && log && (
            <span className="saved started">
              {log.marked || parts.filter((p) => p).length > 1
                ? `Test ${parts.length > 1 ? parts.indexOf(nextPart(parts, false, !log.marked)) + 1 : 1} of ${parts.length} done: `
                : 'Started: '}
              {log.questions} of {task.questions} questions{log.pct != null ? ` at ${log.pct} %` : ''}
              {log.skipped ? `, ${log.skipped} left unanswered` : ''}
            </span>
          )}
          {finished && log && (
            <span className="saved">
              Done: {log.questions} questions{log.pct != null ? ` at ${log.pct} %` : ''}
              {log.minutes ? ` in ${fmtMinutes(log.minutes)}` : ''}
            </span>
          )}
        </span>
        <span className="task-q">
          <b>{task.questions}</b>
          <span>questions · {time}</span>
        </span>
        {onToggle && <Icon name="chevron" className="icon chev" />}
      </Head>
      <Unfold open={open} className="task-body" id={id}>
        {() => (
          <>
            {!finished && <GoBar task={task} date={date} answered={started ? log?.questions : undefined} marked={log?.marked} />}
            {rounds && (
              <p className="rounds">
                <b>A long set ({fmtMinutes(task.minutes)}):</b> do it in {rounds.rounds} rounds of about {rounds.each} questions, with a
                break in between.
              </p>
            )}
            {folded ? (
              <>
                {marks.length > 0 && (
                  <div className="sm mark-line">
                    {marks.map((x) => (
                      <p key={x}>{withLink(x, x.replace(/^First · /, 'Before Prepare · '))}</p>
                    ))}
                  </div>
                )}
                <details className="why-fold steps-fold">
                  <summary>What it fills in, step by step</summary>
                  {steps}
                </details>
              </>
            ) : (
              steps
            )}
            <div className="task-tools">
              {canSave && !finished && (
                <TimerRow date={date} taskId={task.id} exam={task.timed ? examTime(task.subject, task.questions) : undefined} />
              )}
              <TopicNotes topics={task.topics} />
              {!(note && !log) && (
                <details className="why-fold">
                  <summary>Why today</summary>
                  {why}
                </details>
              )}
            </div>
            {canSave ? (
              <form className={`save${preview ? ' two' : ''}`} onSubmit={save} aria-label={`Save set ${index + 1}`}>
                <label>
                  {rounds ? 'Questions in it' : 'Questions done'}
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={999}
                    value={n}
                    onChange={(e) => setTyped({ ...typed, n: e.target.value })}
                  />
                </label>
                {!preview && (
                  <label>
                    Correct %
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={100}
                      value={pct}
                      placeholder="e.g. 80"
                      onChange={(e) => setTyped({ ...typed, pct: e.target.value })}
                    />
                  </label>
                )}
                <label>
                  Minutes
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={600}
                    value={min}
                    placeholder={timerOn ? 'from timer' : 'optional'}
                    onChange={(e) => setTyped({ ...typed, min: e.target.value })}
                  />
                </label>
                <button className={finished ? '' : 'pri'} type="submit">
                  <Icon name="check" />
                  {finished ? 'Update' : rounds ? 'Save round' : 'Mark as done'}
                </button>
                {rounds && (
                  <button type="submit" value="last" className="link save-note">
                    Save it and finish the set
                  </button>
                )}
                {started && !rounds && (
                  <p className="sm mut save-note">Mark as done saves the whole set with these figures, in place of what was read so far.</p>
                )}
              </form>
            ) : null}
            {canSave && !preview ? (
              <p className="sm">
                <Link to={`/add?task=${encodeURIComponent(task.id)}&date=${date}`}>Enter the full result</Link>
              </p>
            ) : !canSave ? (
              <p className="sm mut">You can save the result on that day.</p>
            ) : null}
          </>
        )}
      </Unfold>
    </li>
  );
}
