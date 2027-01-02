import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { daysBetween, fmtDate, today } from '../../domain/dates';
import { PASS_MARK, SAFE_MARK, SUBJECT, SUBJECTS, topicById } from '../../domain/syllabus';
import type { Bank, SubjectCode } from '../../domain/types';
import { weakTopics } from '../../engine/insights';
import { buildModel } from '../../engine/model';
import { nextExamFor, subjectStatusOn } from '../../engine/phases';
import { availableTopics } from '../../engine/planner';
import { PRACTISE_KINDS, PRACTISE_SIZES, practiseMax, practisePick, practiseSet, type PractiseKind } from '../../engine/practise';
import Hero from '../components/Hero';
import Icon from '../components/Icon';
import TaskCard from '../components/TaskCard';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';
import { BANK_LABEL, subjectGroup } from '../labels';

const KIND_LABEL: Record<PractiseKind, string> = { unseen: 'New', wrong: 'Wrong', mixed: 'Mixed' };
/** FreeTAS is for progress tests: offered from this many days before one. */
const FREETAS_DAYS = 21;
const cls = (v: number) => (v < PASS_MARK ? 'bad' : v >= SAFE_MARK ? 'ok' : 'warn');
/** The size picked last, so the way back from the timer opens the same set. */
const SIZE_KEY = 'atplPlanner.practiseSize';
const n = (v: number) => v.toLocaleString('en-GB');

/** A set of your own: pick a topic, what to practise there and how many questions, then do it like a planned set. */
export default function Practise() {
  const s = usePlanner();
  const t = today();
  const [params, setParams] = useSearchParams();
  const weak = useMemo(() => weakTopics(s, 4, undefined, t), [s, t]);
  const bank: Bank = params.get('bank') === 'freetas' ? 'freetas' : 'atplq';
  const model = useMemo(() => buildModel(s, null, bank), [s, bank]);
  const asked = params.get('topic') ?? '';
  // without a topic in the link: your weakest one, else the first topic of a subject in class
  const start = useMemo(() => {
    if (weak[0]) return weak[0].id;
    const code = SUBJECTS.find((x) => subjectStatusOn(s, x.code, t) === 'inClass')?.code ?? '010';
    return availableTopics(s, code, t)[0] ?? SUBJECT[code].topics[0].id;
  }, [weak, s, t]);
  const pick = practisePick(s, t, asked, bank, model) ?? practisePick(s, t, start, bank, model)!;
  const { subject, topic } = topicById(pick.topic)!;
  const wanted = PRACTISE_KINDS.find((k) => k === params.get('kind'));
  const kind = wanted && practiseMax(pick, wanted) > 0 ? wanted : pick.kind;
  const size = PRACTISE_SIZES.find((x) => x === Number(params.get('n') ?? sessionStorage.getItem(SIZE_KEY))) ?? 20;
  const most = practiseMax(pick, kind);
  const task = practiseSet(s, t, pick, kind, size, bank);
  const [saved, setSaved] = useState('');
  const go = (p: Record<string, string | null>) => {
    setSaved('');
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        for (const [k, v] of Object.entries(p))
          if (v) next.set(k, v);
          else next.delete(k);
        return next;
      },
      { replace: true },
    );
  };

  const exam = nextExamFor(s, subject.code, t);
  const freetas = bank === 'freetas' || (exam?.kind === 'pt' && daysBetween(t, exam.date) <= FREETAS_DAYS);
  const had = useMemo(() => availableTopics(s, subject.code, t).includes(topic.id), [s, subject.code, topic.id, t]);
  const doneToday = s.logs
    .filter((l) => l.date === t && l.topics.includes(topic.id) && l.mode !== 'preview')
    .reduce((a, l) => a + l.questions, 0);

  return (
    <main className="practise">
      <Hero>
        <h1>Practise</h1>
        <p className="lede">Any topic, whenever you like. It counts like a planned set, and the next days adjust.</p>
      </Hero>

      <section className="card pr-pick" aria-label="Your set">
        <div className="pr-where">
          <label>
            Subject
            <select
              value={subject.code}
              onChange={(e) => {
                const code = e.target.value as SubjectCode;
                const first = weak.find((w) => w.subject === code)?.id ?? availableTopics(s, code, t)[0] ?? SUBJECT[code].topics[0].id;
                go({ topic: first, kind: null });
              }}
            >
              {SUBJECTS.map((x) => (
                <option key={x.code} value={x.code}>
                  {x.code} {x.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Topic
            <select value={topic.id} onChange={(e) => go({ topic: e.target.value, kind: null })}>
              {subject.topics.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.id} {x.title}
                </option>
              ))}
            </select>
          </label>
          {topic.subtopics.length > 1 && (
            <label>
              Subtopic
              <select value={pick.subtopic ?? ''} onChange={(e) => go({ topic: e.target.value || topic.id, kind: null })}>
                <option value="">All subtopics</option>
                {topic.subtopics.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.id} {x.title}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <dl className="pr-figs">
          <div>
            <dt>Score</dt>
            <dd className={pick.score == null ? '' : cls(pick.score)}>{pick.score == null ? '–' : `${Math.round(pick.score)} %`}</dd>
          </div>
          <div>
            <dt>Seen</dt>
            <dd>
              {n(pick.seen)} <small>of {n(pick.total)}</small>
            </dd>
          </div>
          <div>
            <dt>Last practised</dt>
            <dd>{pick.lastPractice ? (pick.lastPractice === t ? 'Today' : fmtDate(pick.lastPractice)) : '–'}</dd>
          </div>
        </dl>
        {!had && (
          <p className="callout sm">
            <Icon name="info" />
            <span>
              You have not had this topic in class yet, as far as the planner knows. A result here opens it for the plan.{' '}
              <Link to={`/subjects?open=${subject.code}&topic=${topic.id}`}>What you have had</Link>
            </span>
          </p>
        )}

        <div className="pr-opts">
          <div className="pr-opt">
            <span className="lbl" id="pr-kind">
              What
            </span>
            <div className="seg pr-kinds" role="group" aria-labelledby="pr-kind">
              {PRACTISE_KINDS.map((k) => {
                const max = practiseMax(pick, k);
                return (
                  <button key={k} type="button" aria-pressed={kind === k} disabled={!max} onClick={() => go({ kind: k })}>
                    {KIND_LABEL[k]}
                    <small>
                      {k === 'mixed'
                        ? practiseMax(pick, 'unseen')
                          ? 'seen and new'
                          : 'seen before'
                        : k === 'wrong'
                          ? max
                            ? `about ${n(max)}`
                            : 'none open'
                          : `${n(max)} left`}
                    </small>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="pr-opt">
            <span className="lbl" id="pr-size">
              Questions
            </span>
            <div className="seg" role="group" aria-labelledby="pr-size">
              {PRACTISE_SIZES.map((x, i) => (
                <button
                  key={x}
                  type="button"
                  aria-pressed={size === x}
                  // a size far above what is left would be the same set
                  disabled={i > 0 && PRACTISE_SIZES[i - 1] >= most && size !== x}
                  onClick={() => {
                    sessionStorage.setItem(SIZE_KEY, String(x));
                    go({ n: String(x) });
                  }}
                >
                  {x}
                </button>
              ))}
            </div>
          </div>
          {freetas && (
            <div className="pr-opt">
              <span className="lbl" id="pr-bank">
                Bank
              </span>
              <div className="seg" role="group" aria-labelledby="pr-bank">
                {(['atplq', 'freetas'] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    aria-pressed={bank === b}
                    onClick={() => go({ bank: b === 'atplq' ? null : b, kind: null })}
                  >
                    {BANK_LABEL[b]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="pr-set">
        {saved && (
          <p className="callout pr-saved" role="status">
            <Icon name="check" />
            <span>
              <b>Saved.</b> {saved} Here is the next set, or go back to <Link to="/">Today</Link>.
            </span>
          </p>
        )}
        <h2 className="unseen">Your set</h2>
        <ol className="tasks">
          <TaskCard
            key={task.id + task.questions}
            task={task}
            index={0}
            date={t}
            canSave
            open
            next={false}
            note={doneToday ? `${n(doneToday)} questions in this topic today already` : 'Your own set, on top of the plan'}
            onSaved={() => {
              const l = useStore.getState().logs.find((x) => x.date === t && x.taskId === task.id);
              setSaved(
                `${l?.questions ?? task.questions} questions in ${SUBJECT[subject.code].short} ${pick.subtopic ?? topic.id}${l?.pct != null ? ` at ${l.pct} %` : ''}.`,
              );
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </ol>
      </div>

      {weak.length > 1 && (
        <section className="card pr-weak">
          <h2>Worth another look</h2>
          <ul className="pr-list">
            {weak
              .filter((w) => w.id !== topic.id)
              .slice(0, 3)
              .map((w) => (
                <li key={w.id}>
                  <button
                    type="button"
                    className="pick"
                    onClick={() => {
                      go({ topic: w.sub?.id ?? w.id, kind: null, bank: null });
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    <b data-sg={subjectGroup(w.subject)}>{SUBJECT[w.subject].short}</b>
                    <span>
                      {w.id} {w.title}
                      {w.sub && <small className="mut">mostly {w.sub.title}</small>}
                    </span>
                    <b className={cls(w.score)}>{w.score} %</b>
                    <Icon name="chevron" />
                  </button>
                </li>
              ))}
          </ul>
        </section>
      )}
    </main>
  );
}
