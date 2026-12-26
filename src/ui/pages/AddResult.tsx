import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { doneExtras } from '../../engine/extra';
import { addDays, fmtDate, isISODate, today } from '../../domain/dates';
import { SUBJECT, SUBJECTS } from '../../domain/syllabus';
import type { Bank, Mode, ResultLog, SubjectCode, Task } from '../../domain/types';
import { planDay } from '../../engine/planner';
import { buildLogs, figuresOf, type ManualResult } from '../../import/manualResult';
import { useStore } from '../../store/useStore';
import { offerUndo } from '../undo';
import Hero from '../components/Hero';
import Icon from '../components/Icon';
import { scoreClass } from '../components/SyncPrompt';
import DateInput from '../components/DateInput';
import { usePlanner } from '../hooks';
import { combineLogs } from '../../domain/taskResult';
import { logsWithSubtopics, partsWithSubtopics } from '../../domain/subtopicParts';
import { BANK_LABEL, MODE_LABEL, refLabel } from '../labels';
import { doneIds } from '../../engine/setDone';

const MODES = (Object.keys(MODE_LABEL) as Mode[]).filter((m) => m !== 'preview');
const PASS = 75;
const clock = (iso?: string) => (iso ? new Date(iso) : new Date()).toTimeString().slice(0, 5);
const num = (v: string) => (v.trim() === '' ? undefined : +v.replace(',', '.'));

interface Draft {
  date: string;
  time: string;
  bank: Bank;
  subject: SubjectCode;
  topics: string[];
  subtopics: string[];
  mode: Mode;
  name: string;
  total: string;
  correct: string;
  pct: string;
  skipped: string;
  minutes: string;
  byPct: boolean;
  taskId: string;
}

function draftFrom(log: ResultLog | undefined, task: Task | undefined, date: string, last?: ResultLog): Draft {
  if (log)
    return {
      date: log.date,
      time: clock(log.at),
      bank: log.bank,
      subject: log.subject,
      topics: log.topics,
      subtopics: log.subtopics ?? [],
      mode: log.mode === 'preview' ? 'mixed' : log.mode,
      name: log.name ?? '',
      total: String(log.questions + (log.skipped ?? 0)),
      correct: log.correct != null ? String(log.correct) : '',
      pct: log.correct == null && log.pct != null ? String(log.pct) : '',
      skipped: log.skipped ? String(log.skipped) : '',
      minutes: log.minutes ? String(log.minutes) : '',
      byPct: log.correct == null && log.pct != null,
      taskId: log.taskId ?? '',
    };
  return {
    date,
    time: clock(),
    bank: task?.bank ?? last?.bank ?? 'atplq',
    subject: task?.subject ?? last?.subject ?? '010',
    topics: task?.topics ?? [],
    subtopics: task?.subtopics ?? [],
    mode: task && task.mode !== 'preview' ? task.mode : 'unseen',
    name: '',
    total: task ? String(task.questions) : '',
    correct: '',
    pct: '',
    skipped: '',
    minutes: '',
    byPct: false,
    taskId: task?.id ?? '',
  };
}

/**
 * Adding (or changing) a result by hand, made for the phone and iPad where the extension cannot run:
 * where and what, subject and topics, the figures of the result (correct answers or the score), time
 * taken, when, and which planned set it counts as. Optionally split by topic.
 */
/** A fresh form for every way here, also from this page itself: a result saved, then another one opened. */
export default function AddResult() {
  const { key, search } = useLocation();
  return <AddForm key={key + search} />;
}

function AddForm() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  // opened straight from a link there is no page to go back to
  const cancel = () => ((window.history.state?.idx ?? 0) > 0 ? navigate(-1) : navigate(params.get('edit') ? '/history' : '/'));
  const s = usePlanner();
  const saveResults = useStore((x) => x.saveResults);
  const removeLogs = useStore((x) => x.removeLogs);
  const restoreLogs = useStore((x) => x.restoreLogs);
  const editing = s.logs.find((l) => l.id === params.get('edit'));
  const startDate = isISODate(params.get('date')) && params.get('date')! <= today() ? params.get('date')! : today();
  const plannedTask = useMemo(() => {
    const id = params.get('task');
    if (!id) return undefined;
    return [...(s.plans[startDate] ?? planDay(startDate, s)).tasks, ...doneExtras(s.logs, startDate)].find((t) => t.id === id);
  }, [params, s, startDate]);
  // a set already done: its result, to change (the figures it was saved with, not an empty form)
  const prior = useMemo(() => {
    const id = params.get('task');
    return id && !editing ? combineLogs(s.logs.filter((l) => l.date === startDate && l.taskId === id)) : undefined;
  }, [params, s.logs, startDate, editing]);

  const [d, setD] = useState<Draft>(() => draftFrom(editing ?? prior, plannedTask, startDate, s.logs.at(-1)));
  // open sets of today and yesterday, to pick from first: most results are a planned set
  const open = useMemo(() => {
    const out: { date: string; task: Task }[] = [];
    for (const day of [today(), addDays(today(), -1)]) {
      if (day < s.settings.planStart) continue;
      const plan = s.plans[day] ?? (day === today() ? planDay(day, s) : undefined);
      const done = doneIds(s.logs, day, plan?.tasks ?? []);
      for (const t of plan?.tasks ?? []) if (t.mode !== 'preview' && !done.has(t.id)) out.push({ date: day, task: t });
    }
    return out;
  }, [s]);
  // 'pick': choose the set; 'set': a planned set, only the figures to fill in; 'full': everything
  const [step, setStep] = useState<'pick' | 'set' | 'full'>(() => (editing ? 'full' : plannedTask ? 'set' : open.length ? 'pick' : 'full'));
  const [split, setSplit] = useState<Record<string, { q: string; c: string }>>({});
  // scores per subtopic of a result being changed, e.g. one the extension read without them
  const [subScores, setSubScores] = useState<Record<string, { q: string; c: string }>>(() =>
    Object.fromEntries(
      (editing?.parts ?? [])
        .filter((p) => p.id.split('-').length === 3)
        .map((p) => [p.id, { q: String(p.questions), c: String(p.correct) }]),
    ),
  );
  const [msg, setMsg] = useState('');
  // open from the start when a value stands there, and not shut again while you clear it
  const [moreOpen] = useState(() => !!(d.skipped.trim() || d.name.trim()));
  const [saved, setSaved] = useState<string | null>(null);
  const set = (p: Partial<Draft>) => {
    setD({ ...d, ...p });
    setMsg('');
  };

  // sets of that day this result can count as
  const tasks = useMemo(() => {
    if (d.date < s.settings.planStart || d.date > today()) return [];
    const plan = s.plans[d.date] ?? (d.date === today() ? planDay(d.date, s) : undefined);
    return [...(plan?.tasks ?? []), ...doneExtras(s.logs, d.date)].filter(
      (t) => t.bank === d.bank && t.subject === d.subject && t.mode !== 'preview',
    );
  }, [d.date, d.bank, d.subject, s]);
  const taskOk = tasks.some((t) => t.id === d.taskId);

  const input: ManualResult = {
    date: d.date,
    time: d.time,
    bank: d.bank,
    subject: d.subject,
    topics: d.topics,
    subtopics: d.subtopics,
    mode: taskOk ? tasks.find((t) => t.id === d.taskId)!.mode : d.mode,
    name: d.name,
    total: num(d.total) ?? 0,
    skipped: num(d.skipped),
    correct: d.byPct ? undefined : num(d.correct),
    pct: d.byPct ? num(d.pct) : undefined,
    minutes: num(d.minutes),
    taskId: taskOk ? d.taskId : undefined,
    split: editing
      ? undefined
      : d.topics.map((t) => ({ topic: t, questions: num(split[t]?.q ?? '') ?? 0, correct: num(split[t]?.c ?? '') ?? 0 })),
  };
  const fig = d.total && (d.byPct ? d.pct : d.correct) ? figuresOf(input) : null;

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const built = buildLogs(input);
    if ('error' in built) return setMsg(built.error);
    let logs = built;
    // the bank's answers per topic stay with a result whose figures were not changed
    const same = !!editing && logs.length === 1 && logs[0].subject === editing.subject && logs[0].questions === editing.questions;
    if (same && editing?.parts) logs[0].parts = editing.parts;
    // scores per subtopic typed in: they become the result's parts
    const entries = Object.entries(subScores)
      .map(([id, x]) => ({ id, questions: num(x.q) ?? 0, correct: num(x.c) ?? 0 }))
      .filter((x) => x.questions > 0 && x.id.startsWith(d.subject + '-'));
    if (!editing && entries.length) {
      const withSubs = logsWithSubtopics(logs, entries);
      if ('error' in withSubs) return setMsg(withSubs.error);
      logs = withSubs;
    }
    const hadSubs = editing?.parts?.some((p) => p.id.split('-').length === 3);
    if (editing && logs.length === 1 && (entries.length || hadSubs)) {
      // what the bank said per topic (subtopics folded into their topic), while the figures are the same
      const byTopic = new Map<string, { id: string; questions: number; correct: number }>();
      for (const p of same ? (editing.parts ?? []) : []) {
        const t = p.id.split('-').slice(0, 2).join('-');
        const x = byTopic.get(t) ?? { id: t, questions: 0, correct: 0 };
        byTopic.set(t, { id: t, questions: x.questions + p.questions, correct: x.correct + p.correct });
      }
      const parts = partsWithSubtopics({ ...logs[0], parts: byTopic.size ? [...byTopic.values()] : undefined }, entries);
      if ('error' in parts) return setMsg(parts.error);
      logs[0].parts = parts.length ? parts : undefined;
      const subs = parts.filter((p) => p.id.split('-').length === 3).map((p) => p.id);
      logs[0].subtopics = subs.length ? subs : logs[0].subtopics?.filter((x) => !hadSubs || !editing.parts?.some((p) => p.id === x));
    }
    saveResults(logs, {
      replaceId: editing?.id,
      replaceTask: input.taskId ? { taskId: input.taskId, date: input.date } : undefined,
    });
    const q = logs.reduce((a, l) => a + l.questions, 0);
    setSaved(
      `${q} questions in ${SUBJECT[d.subject].short}${fig && !('error' in fig) ? ` at ${fig.pct} %` : ''}, ${d.date === today() ? 'today' : fmtDate(d.date)} ${d.time}.`,
    );
  };

  if (saved)
    return (
      <main>
        <section className="card done-card" role="status">
          <Icon name="check" />
          <div className="grow">
            <h2>{editing ? 'Result changed' : 'Result saved'}</h2>
            <p>{saved} Coverage, scores and the plan are updated.</p>
          </div>
        </section>
        <div className="row">
          {!editing && (
            <button
              className="pri big"
              onClick={() => {
                setD({ ...d, total: '', correct: '', pct: '', skipped: '', minutes: '', name: '', taskId: '', time: clock() });
                setSplit({});
                setSaved(null);
                setStep(open.length ? 'pick' : 'full');
              }}
            >
              Add another
            </button>
          )}
          <Link className="btn big" to="/history">
            History
          </Link>
          <Link className="btn big" to="/">
            Today
          </Link>
        </div>
      </main>
    );

  const topics = SUBJECT[d.subject].topics;
  const setLine = (t: Task) =>
    `${BANK_LABEL[t.bank]} · ${t.questions} questions · ${t.topics.length === 1 ? refLabel(t.topics[0]) : t.topics.length ? t.topics.join(', ') : 'all topics'}`;

  if (step === 'pick')
    return (
      <main className="add">
        <Hero>
          <h1>Add a result</h1>
          <p className="lede">Which set did you do? Tap it, then enter how it went.</p>
        </Hero>
        <section className="card">
          <h2>Open sets from your plan</h2>
          <ul className="pick-list">
            {open.map(({ date, task }) => (
              <li key={date + task.id}>
                <button
                  type="button"
                  className={`pick m-${task.mode}`}
                  onClick={() => {
                    setD({ ...draftFrom(undefined, task, date), time: clock() });
                    setStep('set');
                  }}
                >
                  <span className="grow">
                    <b className="pick-top">{SUBJECT[task.subject].name}</b>
                    <span className="sm mut">
                      {date === today() ? '' : 'Yesterday · '}
                      {setLine(task)}
                    </span>
                    <span className="task-kind">
                      <span className="kind">{MODE_LABEL[task.mode]}</span>
                    </span>
                  </span>
                  <Icon name="right" />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="big wide" onClick={() => setStep('full')}>
            <Icon name="plus" /> Something else (not in the plan)
          </button>
        </section>
      </main>
    );

  const picked = step === 'set' ? (s.plans[d.date] ?? planDay(d.date, s)).tasks.find((t) => t.id === d.taskId) : undefined;
  const listOf = (x: { topics: string[]; subtopics?: string[] }) => [...x.topics, ...(x.subtopics ?? [])].sort().join();
  const changedTopics = !picked || listOf(picked) !== listOf(d);

  return (
    <main className="add">
      <Hero>
        <h1>{editing ? 'Edit result' : 'Add a result'}</h1>
        {!picked && <p className="lede">A set, a quiz or a mock exam you did in ATPLQ or FreeTAS. The plan adapts to it.</p>}
      </Hero>

      <form className={picked ? undefined : 'cols'} onSubmit={save} aria-label={editing ? 'Edit result' : 'Add a result'}>
        {picked ? (
          <>
            <section className={`card picked m-${picked.mode}`}>
              <div className="grow">
                <span className="pick-top">
                  <b>{SUBJECT[picked.subject].name}</b>
                  <span className="tag">{MODE_LABEL[picked.mode]}</span>
                </span>
                <span className="sm mut">
                  {d.date === today() ? 'Today' : fmtDate(d.date)} · {setLine(picked)}
                </span>
              </div>
              <button type="button" className="ghost" onClick={() => setStep(open.length ? 'pick' : 'full')}>
                Change
              </button>
            </section>
            <details className="card more-topics">
              <summary>
                <b>Did other topics or subtopics too?</b>
                {/* the set's own topics stand in the card above */}
                {changedTopics && <span className="sm mut">{chosenLine(d)}</span>}
              </summary>
              <p className="sm mut">Add what you took in beyond the plan. A topic without a subtopic ticked counts as the whole topic.</p>
              <TopicPicker d={d} set={set} />
            </details>
          </>
        ) : (
          <div className="add-col">
            <section className="card">
              <h2>What did you do?</h2>
              <div className="field">
                <span className="lbl">Question bank</span>
                <div className="seg" role="group" aria-label="Question bank">
                  {(Object.keys(BANK_LABEL) as Bank[]).map((b) => (
                    <button key={b} type="button" aria-pressed={d.bank === b} onClick={() => set({ bank: b, taskId: '' })}>
                      {BANK_LABEL[b]}
                    </button>
                  ))}
                </div>
              </div>
              <label className="f">
                Subject
                <select
                  value={d.subject}
                  onChange={(e) => set({ subject: e.target.value as SubjectCode, topics: [], subtopics: [], taskId: '' })}
                >
                  {SUBJECTS.map((x) => (
                    <option key={x.code} value={x.code}>
                      {x.code} {x.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="f">
                Kind of set
                <select value={d.mode} onChange={(e) => set({ mode: e.target.value as Draft['mode'] })}>
                  {MODES.map((m) => (
                    <option key={m} value={m}>
                      {MODE_LABEL[m]}
                    </option>
                  ))}
                </select>
              </label>
              <TopicPicker d={d} set={set} />
            </section>
          </div>
        )}
        <div className="add-col">
          <section className="card">
            <h2>How did it go?</h2>
            <div className="field">
              <span className="lbl">I know</span>
              <div className="seg" role="group" aria-label="Result as">
                <button type="button" aria-pressed={!d.byPct} onClick={() => set({ byPct: false })}>
                  Correct answers
                </button>
                <button type="button" aria-pressed={d.byPct} onClick={() => set({ byPct: true })}>
                  Score in %
                </button>
              </div>
            </div>
            <div className="nums">
              <label className="f">
                Questions
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={999}
                  value={d.total}
                  onChange={(e) => set({ total: e.target.value })}
                />
              </label>
              {d.byPct ? (
                <label className="f">
                  Score %
                  <input type="number" inputMode="decimal" min={0} max={100} value={d.pct} onChange={(e) => set({ pct: e.target.value })} />
                </label>
              ) : (
                <label className="f">
                  Correct
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={999}
                    value={d.correct}
                    onChange={(e) => set({ correct: e.target.value })}
                  />
                </label>
              )}
              <label className="f">
                Minutes
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={600}
                  placeholder="optional"
                  value={d.minutes}
                  onChange={(e) => set({ minutes: e.target.value })}
                />
              </label>
            </div>
            <div className="figures" aria-live="polite">
              {!fig ? (
                <span className="mut">Enter the questions and {d.byPct ? 'the score' : 'the correct answers'}.</span>
              ) : 'error' in fig ? (
                <span className="bad">{fig.error}</span>
              ) : (
                <>
                  <b className={`big ${scoreClass(fig.pct)}`}>{fig.pct} %</b>
                  <span>
                    {fig.correct} correct · {fig.wrong} wrong{input.skipped ? ` · ${input.skipped} unanswered` : ''}
                    <br />
                    <span className={fig.pct >= PASS ? 'ok' : 'bad'}>{fig.pct >= PASS ? 'Over' : 'Below'} the 75 % pass mark</span>
                    {input.minutes ? ` · ${Math.round((input.minutes * 60) / fig.answered)} s per question` : ''}
                  </span>
                </>
              )}
            </div>

            {!editing && d.topics.length > 1 && (
              <details className="split">
                <summary>Score per topic (optional)</summary>
                <p className="sm mut">
                  If the bank shows the result per topic, enter it: each topic is saved on its own, so weak topics show up.
                </p>
                <table>
                  <thead>
                    <tr>
                      <th>Topic</th>
                      <th className="r">Questions</th>
                      <th className="r">Correct</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.topics.map((t) => (
                      <tr key={t}>
                        <td>
                          <b>{t.slice(4)}</b> {topics.find((x) => x.id === t)?.title}
                        </td>
                        <td className="r">
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            aria-label={`Questions in ${t}`}
                            value={split[t]?.q ?? ''}
                            onChange={(e) => setSplit({ ...split, [t]: { q: e.target.value, c: split[t]?.c ?? '' } })}
                          />
                        </td>
                        <td className="r">
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            aria-label={`Correct in ${t}`}
                            value={split[t]?.c ?? ''}
                            onChange={(e) => setSplit({ ...split, [t]: { q: split[t]?.q ?? '', c: e.target.value } })}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            )}
            <SubtopicScores
              subject={d.subject}
              topics={
                editing?.parts?.length
                  ? [...new Set(editing.parts.map((p) => p.id.slice(0, 6)))]
                  : [...new Set([...d.topics, ...d.subtopics.map((x) => x.slice(0, 6))])]
              }
              value={subScores}
              set={setSubScores}
            />
            <details className="split" open={moreOpen}>
              <summary>Unanswered and name (optional)</summary>
              <div className="nums two">
                <label className="f">
                  Unanswered
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={999}
                    placeholder="0"
                    value={d.skipped}
                    onChange={(e) => set({ skipped: e.target.value })}
                  />
                </label>
                <label className="f">
                  Name
                  <input value={d.name} maxLength={80} placeholder="e.g. PT 2 simulation" onChange={(e) => set({ name: e.target.value })} />
                </label>
              </div>
            </details>
          </section>

          {picked ? (
            <details className="card when-small">
              <summary>
                Finished at {d.time} {d.date === today() ? 'today' : fmtDate(d.date)}
              </summary>
              <label className="f">
                Finished at
                <input type="time" value={d.time} onChange={(e) => set({ time: e.target.value })} />
              </label>
            </details>
          ) : (
            <section className="card">
              <h2>When</h2>
              <div className="seg" role="group" aria-label="Day">
                {[today(), addDays(today(), -1)].map((x, i) => (
                  <button key={x} type="button" aria-pressed={d.date === x} onClick={() => set({ date: x, taskId: '' })}>
                    {i ? 'Yesterday' : 'Today'}
                  </button>
                ))}
              </div>
              <div className="nums two">
                <label className="f">
                  Date
                  <DateInput value={d.date} max={today()} onChange={(date) => set({ date, taskId: '' })} />
                </label>
                <label className="f">
                  Finished at
                  <input type="time" value={d.time} onChange={(e) => set({ time: e.target.value })} />
                </label>
              </div>
              {tasks.length > 0 && (
                <label className="f">
                  Counts as
                  <select value={taskOk ? d.taskId : ''} onChange={(e) => set({ taskId: e.target.value })}>
                    <option value="">Extra practice</option>
                    {tasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        Planned set: {MODE_LABEL[t.mode]}, {t.topics.join(', ') || 'all topics'}, {t.questions} questions
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </section>
          )}

          <div className="save-bar">
            {msg && (
              <p className="bad" role="alert">
                {msg}
              </p>
            )}
            <div className="row">
              <button className="pri big grow" type="submit">
                <Icon name="check" />
                {editing ? 'Save changes' : 'Save result'}
              </button>
              <button type="button" className="big" onClick={cancel}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      </form>
      {editing && (
        <button
          type="button"
          className="link sm del-result"
          onClick={() => {
            removeLogs([editing.id]);
            offerUndo('Result deleted.', () => restoreLogs([editing]));
            cancel();
          }}
        >
          Delete this result
        </button>
      )}
    </main>
  );
}

/** What is chosen, in one short line. */
function chosenLine(d: Draft): string {
  if (!d.topics.length) return 'Now: the whole subject';
  const n = d.subtopics.length;
  const one = d.topics.length === 1 ? SUBJECT[d.subject].topics.find((t) => t.id === d.topics[0]) : undefined;
  return `Now: ${one ? one.title : `topics ${d.topics.map((t) => t.slice(4)).join(', ')}`}${n ? ` · ${n} subtopic${n > 1 ? 's' : ''}` : ''}`;
}

/** Topics of the subject to tick, and under each ticked topic its subtopics. */
function TopicPicker({ d, set }: { d: Draft; set: (p: Partial<Draft>) => void }) {
  const topics = SUBJECT[d.subject].topics;
  const toggleTopic = (id: string) =>
    d.topics.includes(id)
      ? set({ topics: d.topics.filter((x) => x !== id), subtopics: d.subtopics.filter((x) => !x.startsWith(`${id}-`)) })
      : set({ topics: [...d.topics, id].sort() });
  const toggleSub = (id: string) =>
    set({ subtopics: d.subtopics.includes(id) ? d.subtopics.filter((x) => x !== id) : [...d.subtopics, id].sort() });
  return (
    <>
      <div className="field">
        <span className="lbl">
          Topics <span className="sm">{d.topics.length ? `· ${d.topics.length} chosen` : '· none chosen: the whole subject'}</span>
        </span>
        <div className="chips" role="group" aria-label="Topics">
          {topics.map((t) => (
            <button key={t.id} type="button" className="chip" aria-pressed={d.topics.includes(t.id)} onClick={() => toggleTopic(t.id)}>
              <b>{t.id.slice(4)}</b> {t.title}
            </button>
          ))}
        </div>
      </div>
      {topics
        .filter((t) => d.topics.includes(t.id) && t.subtopics.length > 0)
        .map((t) => (
          <div className="field" key={t.id}>
            <span className="lbl">
              Subtopics of {t.id.slice(4)} {t.title} <span className="sm">(optional; none: the whole topic)</span>
            </span>
            <div className="chips" role="group" aria-label={`Subtopics of ${t.id}`}>
              {t.subtopics.map((x) => (
                <button key={x.id} type="button" className="chip" aria-pressed={d.subtopics.includes(x.id)} onClick={() => toggleSub(x.id)}>
                  <b>{x.id.slice(7)}</b> {x.title}
                </button>
              ))}
            </div>
          </div>
        ))}
    </>
  );
}

/** Scores per subtopic for a result: questions and correct answers, as the bank showed them. */
function SubtopicScores({
  subject,
  topics,
  value,
  set,
}: {
  subject: SubjectCode;
  topics: string[];
  value: Record<string, { q: string; c: string }>;
  set: (v: Record<string, { q: string; c: string }>) => void;
}) {
  const list = SUBJECT[subject].topics.filter((t) => topics.includes(t.id));
  const filled = Object.values(value).filter((x) => x.q.trim()).length;
  return (
    <details className="split sub-scores-edit" open={filled > 0}>
      <summary>Score per subtopic{filled ? ` (${filled})` : ' (optional)'}</summary>
      <p className="sm mut">
        As ATPLQ’s Study analytics shows them during a test: questions and correct answers for each subtopic you know. The rest of a topic’s
        answers stays with the topic. With several topics, enter their score per topic too, or subtopics that add up to the whole result.
      </p>
      {list.length ? (
        <table>
          <thead>
            <tr>
              <th>Subtopic</th>
              <th className="r">Questions</th>
              <th className="r">Correct</th>
            </tr>
          </thead>
          {list.map((t) => (
            <tbody key={t.id}>
              <tr className="sub-scores-topic">
                <th colSpan={3}>
                  {t.id} {t.title}
                </th>
              </tr>
              {t.subtopics.map((x) => (
                <tr key={x.id}>
                  <td>
                    <b>{x.id.slice(7)}</b> {x.title}
                  </td>
                  <td className="r">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      aria-label={`Questions in ${x.id}`}
                      value={value[x.id]?.q ?? ''}
                      onChange={(e) => set({ ...value, [x.id]: { q: e.target.value, c: value[x.id]?.c ?? '' } })}
                    />
                  </td>
                  <td className="r">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      aria-label={`Correct in ${x.id}`}
                      value={value[x.id]?.c ?? ''}
                      onChange={(e) => set({ ...value, [x.id]: { q: value[x.id]?.q ?? '', c: e.target.value } })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      ) : (
        <p className="sm mut">Pick the topics of this result above first.</p>
      )}
    </details>
  );
}
