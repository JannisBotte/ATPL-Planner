import { examPct, isExamMode } from '../../engine/mockResult';
import { reviewYear } from '../../domain/season';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate, today } from '../../domain/dates';
import { offerUndo } from '../undo';
import { doubles } from '../../import/doubles';
import { SUBJECT, SUBJECTS } from '../../domain/syllabus';
import type { Bank, ResultLog, SubjectCode } from '../../domain/types';
import { useStore } from '../../store/useStore';
import Icon from '../components/Icon';
import Hero from '../components/Hero';
import StudyTimeCard from '../components/StudyTimeCard';
import WeekCard from '../components/WeekCard';
import YearCard from '../components/YearCard';
import ExtensionCheck from '../components/ExtensionCheck';
import { scoreClass } from '../components/SyncPrompt';
import { BANK_TIP, MODE_TIP } from '../tips';
import { BANK_LABEL, MODE_LABEL, refLabel, subjectGroup } from '../labels';

const PERIODS: [string, number][] = [
  ['7 days', 7],
  ['30 days', 30],
  ['All', 0],
];

/** "Tuesday 15 Dec", with the year only for another year than this one. */
const dayTitle = (d: string) =>
  new Date(d + 'T12:00:00').toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    ...(d.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }),
  });
const time = (l: ResultLog) => (l.at ? new Date(l.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');

/** Weighted average of results that have one. */
function avg(logs: ResultLog[]): number | undefined {
  const s = logs.filter((l) => l.pct != null);
  const n = s.reduce((a, l) => a + l.questions, 0);
  return n ? Math.round(s.reduce((a, l) => a + l.pct! * l.questions, 0) / n) : undefined;
}

/** Room for the figures beside the results; else they are folded above them. */
const wide = typeof window !== 'undefined' && !!window.matchMedia?.('(min-width: 1080px)').matches;

/** Results you entered and the extension read too: counted once at a tap. */
function Doubles() {
  const logs = useStore((s) => s.logs);
  const merge = useStore((s) => s.mergeDoubles);
  const found = useMemo(() => doubles(logs), [logs]);
  if (!found.length) return null;
  const one = found.length === 1;
  return (
    <div className="callout doubles">
      <Icon name="alert" />
      <details className="grow">
        <summary>{one ? 'One result is' : `${found.length} results are`} in twice: entered by you and read by the extension</summary>
        <ul className="sm">
          {found.map(({ own }) => (
            <li key={own.id}>
              {fmtDate(own.date)} · {SUBJECT[own.subject].short} {own.topics.join(', ')} · {own.questions} questions
              {own.pct != null ? ` at ${own.pct} %` : ''}
            </li>
          ))}
        </ul>
        <p className="sm mut">The bank’s record stays, with your set and time. Your own entry goes.</p>
      </details>
      <button type="button" className="pri" onClick={merge}>
        Count {one ? 'it' : 'them'} once
      </button>
    </div>
  );
}

/** Days open at first; the ones before are one line each until you open them. */
const OPEN_DAYS = 1;

/** One day: its questions and score, and folded out every result. */
function Day({ date, items, open: first }: { date: string; items: ResultLog[]; open: boolean }) {
  const plans = useStore((s) => s.plans);
  const removeLogs = useStore((s) => s.removeLogs);
  const restoreLogs = useStore((s) => s.restoreLogs);
  const [open, setOpen] = useState(first);
  const setOf = (l: ResultLog) => (l.taskId ? plans[l.date]?.tasks.find((t) => t.id === l.taskId) : undefined);
  const s = avg(items);
  const subjects = [...new Set(items.map((l) => l.subject))];
  return (
    <section className={`card hist${open ? '' : ' shut'}`}>
      <h2>
        <button type="button" className="hist-day" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="hist-date">{dayTitle(date)}</span>
          {!open && (
            <span className="hist-subs">
              {subjects.map((c) => (
                <b key={c} data-sg={subjectGroup(c)}>
                  {SUBJECT[c].short}
                </b>
              ))}
            </span>
          )}
          <span className="hist-sum">
            {items.reduce((a, l) => a + l.questions, 0)} questions
            {s != null && (
              <>
                {' · '}
                <b className={scoreClass(s)}>{s} %</b>
              </>
            )}
          </span>
          <Icon name="chevron" />
        </button>
      </h2>
      {open && (
        <>
          <ul className="hist-list">
            {items.map((l) => {
              const set = setOf(l);
              const refs = l.subtopics?.length ? l.subtopics : l.topics;
              return (
                <li key={l.id} className={`m-${l.mode}`}>
                  <span className="hist-what">
                    <b>{SUBJECT[l.subject].name}</b>
                    {l.name && <span>{l.name}</span>}
                    {l.parts?.length ? (
                      <span className="hist-parts">
                        {l.parts.map((x, i) => {
                          const pct = Math.round((x.correct / x.questions) * 100);
                          return (
                            <span key={x.id}>
                              {i > 0 && ' · '}
                              {refLabel(x.id)} <b className={scoreClass(pct)}>{pct} %</b>{' '}
                              <span className="mut">
                                ({x.correct}/{x.questions})
                              </span>
                            </span>
                          );
                        })}
                      </span>
                    ) : (
                      refs.length > 0 && <span className="hist-refs">{refs.map(refLabel).join(' · ')}</span>
                    )}
                    <span className="mut">
                      {l.at && `${time(l)} · `}
                      <span className="nw" data-tip={MODE_TIP[l.mode]}>
                        {MODE_LABEL[l.mode]}
                      </span>
                      {' · '}
                      <span data-tip={BANK_TIP[l.bank]}>{BANK_LABEL[l.bank]}</span>
                      {' · '}
                      <span className="nw">
                        {l.questions} question{l.questions === 1 ? '' : 's'}
                      </span>
                      {l.correct != null && <span className="nw">, {l.correct} right</span>}
                      {!!l.skipped && <span className="nw">, {l.skipped} unanswered</span>}
                      {!!l.skipped && isExamMode(l.mode) && examPct(l) != null && (
                        <span className="nw">, {Math.round(examPct(l)!)} % in the exam</span>
                      )}
                      {set && set.questions !== l.questions && <span className="nw">, {set.questions} planned</span>}
                    </span>
                    {l.source === 'extension' && l.bank === 'atplq' && !l.parts?.some((x) => x.id.split('-').length === 3) && (
                      <Link className="add-subs" to={`/add?edit=${l.id}`}>
                        Add scores per subtopic
                      </Link>
                    )}
                  </span>
                  <b className={`hist-num ${scoreClass(l.pct)}`}>{l.pct == null ? '–' : `${l.pct} %`}</b>
                  <span className="hist-actions">
                    <Link className="btn ghost sm" to={`/add?edit=${l.id}`} aria-label="Edit this result" title="Edit">
                      <Icon name="pencil" />
                    </Link>
                    <button
                      className="ghost sm"
                      aria-label="Delete this result"
                      title="Delete"
                      onClick={() => {
                        removeLogs([l.id]);
                        offerUndo('Result deleted.', () => restoreLogs([l]));
                      }}
                    >
                      <Icon name="close" />
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
          <Link className="sm hist-plan" to={`/day/${date}`}>
            See this day’s plan
          </Link>
        </>
      )}
    </section>
  );
}

export default function History() {
  const logs = useStore((s) => s.logs);
  const [subject, setSubject] = useState<SubjectCode | ''>('');
  const [topic, setTopic] = useState('');
  const [bank, setBank] = useState<Bank | ''>('');
  const [days, setDays] = useState(30);
  const [all, setAll] = useState(false);

  const shown = useMemo(() => {
    const from = days ? new Date(Date.now() - days * 864e5).toISOString().slice(0, 10) : '';
    return logs
      .filter(
        (l) => (!subject || l.subject === subject) && (!topic || l.topics.includes(topic)) && (!bank || l.bank === bank) && l.date >= from,
      )
      .sort((a, b) => (b.date + (b.at ?? '')).localeCompare(a.date + (a.at ?? '')));
  }, [logs, subject, topic, bank, days]);
  // the topics of the subject that have results
  const topics = useMemo(() => {
    if (!subject) return [];
    const has = new Set(logs.filter((l) => l.subject === subject).flatMap((l) => l.topics));
    return SUBJECT[subject].topics.filter((t) => has.has(t.id));
  }, [logs, subject]);
  const byDay = useMemo(() => {
    const m = new Map<string, ResultLog[]>();
    for (const l of shown) m.set(l.date, [...(m.get(l.date) ?? []), l]);
    return [...m.entries()];
  }, [shown]);

  const total = shown.reduce((a, l) => a + l.questions, 0);
  const score = avg(shown);

  return (
    <main>
      <Hero page="/history">
        <h1>History</h1>
        <p className="lede">Everything you practised, newest first. Tap the pencil to correct a result.</p>
      </Hero>

      <Link className="btn big pri add-btn" to="/add">
        <Icon name="plus" />
        Add a result
      </Link>

      <Doubles />
      <ExtensionCheck />

      {!logs.length ? (
        <div className="callout">
          <Icon name="history" />
          <span>Nothing here yet. Save a set on Today, or let the extension read ATPLQ or FreeTAS and confirm the new results.</span>
        </div>
      ) : (
        <div className="hist-grid">
          <details className="hist-side" open={wide}>
            <summary>This week, study time{reviewYear(today()) ? ' and your year' : ''}</summary>
            <div>
              <WeekCard />
              <StudyTimeCard />
              <YearCard />
            </div>
          </details>
          <div className="hist-main">
            <div className="row filters">
              <select
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value as SubjectCode | '');
                  setTopic('');
                }}
                aria-label="Subject"
              >
                <option value="">All subjects</option>
                {SUBJECTS.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} {s.name}
                  </option>
                ))}
              </select>
              {topics.length > 1 && (
                <select value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic">
                  <option value="">All topics</option>
                  {topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.id} {t.title}
                    </option>
                  ))}
                </select>
              )}
              <select value={bank} onChange={(e) => setBank(e.target.value as Bank | '')} aria-label="Bank">
                <option value="">Both banks</option>
                <option value="atplq">ATPLQ</option>
                <option value="freetas">FreeTAS</option>
              </select>
              <div className="seg" role="group" aria-label="Period">
                {PERIODS.map(([l, d]) => (
                  <button key={l} aria-pressed={days === d} onClick={() => setDays(d)}>
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div className="kpis three">
              <div className="kpi">
                <b>{total.toLocaleString('en-GB')}</b>
                <span>questions</span>
              </div>
              <div className="kpi">
                <b className={scoreClass(score)}>{score == null ? '–' : `${score} %`}</b>
                <span>average</span>
              </div>
              <div className="kpi">
                <b>{byDay.length}</b>
                <span>study days</span>
              </div>
            </div>

            {!byDay.length && <div className="callout">No results for this selection. Try a longer period or all subjects.</div>}

            {byDay.map(([date, items], i) => (
              <Day key={`${date}-${all}`} date={date} items={items} open={all || i < OPEN_DAYS} />
            ))}
            {byDay.length > OPEN_DAYS && (
              <button type="button" className="link sm hist-all" onClick={() => setAll(!all)}>
                {all ? 'Fold the older days' : 'Open all days'}
              </button>
            )}
            <p className="sm mut hist-foot">
              Progress and the plan count exactly these results. Practised a lot before you started the planner? Add it once as a result
              under <i>Something else</i>.
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
