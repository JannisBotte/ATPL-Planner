import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { addDays, fmtMinutes, today } from '../../domain/dates';
import { SUBJECT, SUBJECTS, examMinutesPerQuestion, subtopicById, topicById } from '../../domain/syllabus';
import type { PlannerState, SubjectCode } from '../../domain/types';
import {
  BEST_MIN_SETS,
  DAY_PART_HOURS,
  DAY_PART_LABEL,
  WEEKDAY,
  WEEKDAY_MIN_DAYS,
  learnSwitches,
  learnedPace,
  logHabits,
  weekdayShares,
} from '../../engine/habits';
import { examGap } from '../../engine/examGap';
import { gapFor, holds, HOLD_NAMED } from '../../engine/memory';
import { buildModel } from '../../engine/model';
import { paceExtremes } from '../../engine/pace';
import { stamina } from '../../engine/stamina';
import { minutesPerQuestion } from '../../engine/planner';
import { perQuestion } from '../time';

const WEEK = 7;
const sets = (n: number) => `${n} set${n === 1 ? '' : 's'}`;

/** Rows a list shows before "Show all". */
const FEW = 4;

function More({ n, onClick }: { n: number; onClick: () => void }) {
  return (
    <button type="button" className="link" onClick={onClick}>
      Show all {n}
    </button>
  );
}

/** What the planner has learned from your results and plans, and what of it the plan uses. */
export default function HowYouStudy({ state }: { state: PlannerState }) {
  const [allPlaces, setAllPlaces] = useState(false);
  const [allStay, setAllStay] = useState(false);
  const h = useMemo(() => logHabits(state), [state]);
  const weeks = useMemo(() => weekdayShares(state, today()), [state]);
  const on = learnSwitches(state);
  const paces = SUBJECTS.map((s) => {
    const own = [h.subjects.atplq?.[s.code], h.subjects.freetas?.[s.code]].filter((p) => !!p);
    const n = own.reduce((a, p) => a + p!.sets, 0);
    return { code: s.code, n, factor: n ? learnedPace(state, s.code) : null };
  })
    .filter((p) => p.factor != null)
    .map((p) => ({ ...p, exam: examMinutesPerQuestion(p.code), own: p.factor! * examMinutesPerQuestion(p.code) }));
  const maxPace = Math.max(...paces.map((p) => Math.max(p.own, p.exam)), 0.1) * 1.03;
  const over = paces.filter((p) => p.own > p.exam * 1.05).sort((a, b) => b.own - b.exam - (a.own - a.exam));
  // a topic's difference in seconds: against your usual time in its subject
  const usual = (code: SubjectCode) => minutesPerQuestion(state, code);
  const apart = (x: { subject: SubjectCode; by: number }) => usual(x.subject) * (x.by - 1);
  const places = useMemo(() => paceExtremes(state), [state]);
  // the ones furthest off, the slowest first
  const placed = places.slice(0, 7);
  const extremes = placed.slice(0, allPlaces ? 7 : FEW).sort((a, b) => b.by - a.by);
  // where the reviews come clearly sooner or later than the ladder says, the quickest forgotten first
  const stay = useMemo(() => {
    const ts = Object.values(buildModel(state, addDays(today(), 1)).topics);
    const all = [...holds({ ...state, settings: { ...state.settings, learn: { ...state.settings.learn, memory: true } } }, ts).topics]
      .filter(([, x]) => x.questions >= HOLD_NAMED)
      .map(([id, x]) => ({ id, subject: id.slice(0, 3) as SubjectCode, questions: x.questions, by: x.by, days: gapFor(WEEK, x.by) }))
      .filter((x) => x.days !== WEEK)
      .sort((a, b) => a.by - b.by);
    return all.length ? (all.length > 6 ? [...all.slice(0, 3), ...all.slice(-3)] : all) : null;
  }, [state]);
  const gap = useMemo(() => examGap(state), [state]);
  const fresh = stamina(state);
  const off = (k: boolean) => (k ? '' : ' (not used: switched off in Settings)');

  return (
    <section className="card">
      <h2>How you study</h2>
      <p className="sm mut" style={{ maxWidth: '75ch' }}>
        Learned from your results and used for the next days. <Link to="/settings#set-learn">Change what is used</Link>
      </p>
      <div className="habits">
        <div>
          <h3>Your pace{off(on.pace)}</h3>
          {h.overall ? (
            <>
              <p className="sm pace-sum">
                As quick as the exam asks or quicker in <b>{paces.length - over.length}</b> of {paces.length} subjects.
                {over[0] && (
                  <>
                    {' '}
                    Furthest over: {SUBJECT[over[0].code].short}, <b>+{perQuestion(over[0].own - over[0].exam)}</b> a question.
                  </>
                )}
              </p>
              <ul className="bars pace-bars" aria-label="Your time for one question by subject">
                {paces.map((p) => (
                  <li key={p.code} title={`${SUBJECT[p.code].name}, from ${sets(p.n)}. The exam gives ${perQuestion(p.exam)}.`}>
                    <span className="pace-subj">{SUBJECT[p.code].short}</span>
                    <span className="pace-track">
                      <span
                        className={`fill${p.n < 3 ? ' low' : p.own > p.exam * 1.05 ? ' over' : ''}`}
                        style={{ width: `${(p.own / maxPace) * 100}%` }}
                      />
                      <i style={{ left: `${(p.exam / maxPace) * 100}%` }} />
                    </span>
                    <span className="v">{perQuestion(p.own)}</span>
                  </li>
                ))}
              </ul>
              <p className="sm mut">
                <i className="pace-key" aria-hidden="true" /> what the exam gives you per question. From {sets(h.overall.sets)} with their
                time, reading explanations included. Set sizes follow it.
              </p>
            </>
          ) : (
            <p className="sm mut">Not enough data yet: it needs 3 sets saved with their minutes.</p>
          )}
        </div>

        <div>
          <h3>Slow and quick topics{off(on.pace)}</h3>
          {extremes.length ? (
            <>
              <ul className="weak pace-off">
                {extremes.map((x) => (
                  <li key={x.id} title={`${x.questions} timed questions`}>
                    <b className={x.by > 1 ? 'warn' : 'ok'}>
                      {x.by > 1 ? '+' : '−'}
                      {perQuestion(Math.abs(apart(x)))}
                    </b>
                    <span>
                      <b>{SUBJECT[x.subject].short}</b> {x.id}{' '}
                      <span className="sm mut">{(subtopicById(x.id)?.subtopic ?? topicById(x.id)?.topic)?.title}</span>
                    </span>
                  </li>
                ))}
              </ul>
              {extremes.length < placed.length && <More n={placed.length} onClick={() => setAllPlaces(true)} />}
              <p className="sm mut">Time per question against your usual in that subject. Set sizes follow it.</p>
            </>
          ) : (
            <p className="sm mut">
              Nothing stands out yet: a topic shows here once your time per question there differs clearly from its subject.
            </p>
          )}
        </div>

        {stay && (
          <div>
            <h3>How long it stays{off(on.memory)}</h3>
            <ul className="weak">
              {(allStay || stay.length <= FEW ? stay : [...stay.slice(0, FEW / 2), ...stay.slice(-FEW / 2)]).map((x) => (
                <li key={x.id} title={`from ${x.questions} reviewed questions`}>
                  <b className={x.days < WEEK ? 'warn' : 'ok'}>{x.days} d</b>
                  <span>
                    <b>{SUBJECT[x.subject].short}</b> {x.id} <span className="sm mut">{topicById(x.id)?.topic.title}</span>
                  </span>
                </li>
              ))}
            </ul>
            {!allStay && stay.length > FEW && <More n={stay.length} onClick={() => setAllStay(true)} />}
            <p className="sm mut">When the {WEEK}-day review comes, by how well you still knew the topic in earlier reviews.</p>
          </div>
        )}

        {gap && (
          <div>
            <h3>Exams against practice</h3>
            <p className="sm">
              {Math.abs(gap.by) < 1 ? (
                'Your exams go about as well as the practice before them: your scores here can be trusted.'
              ) : (
                <>
                  Your exams go {gap.by < 0 ? 'less well' : 'better'} than the four weeks of practice before them. The LBA estimate counts{' '}
                  <b>
                    {Math.round(Math.abs(gap.by))} point{Math.round(Math.abs(gap.by)) === 1 ? '' : 's'} {gap.by < 0 ? 'less' : 'more'}
                  </b>
                  .
                </>
              )}
            </p>
            <p className="sm mut">
              From {gap.scores} subject scores entered under <Link to="/exams">Exams</Link>.
            </p>
          </div>
        )}

        {h.parts.length > 0 && (
          <div>
            <h3>Score by time of day{off(on.timeOfDay)}</h3>
            {
              <>
                <ul className="bars" aria-label="Share correct by time of day">
                  {h.parts.map((p) => (
                    <li key={p.part} className={p.part === h.best ? 'best' : ''} title={`${DAY_PART_HOURS[p.part]}, ${sets(p.sets)}`}>
                      <span>{DAY_PART_LABEL[p.part]}</span>
                      <span className="track">
                        <span className={`fill${p.sets < BEST_MIN_SETS ? ' low' : ''}`} style={{ width: `${p.pct ?? 0}%` }} />
                      </span>
                      <span className="v">{p.pct == null ? '–' : `${Math.round(p.pct)} %`}</span>
                    </li>
                  ))}
                </ul>
                <p className="sm mut">
                  {h.best
                    ? `Best in the ${DAY_PART_LABEL[h.best].toLowerCase()} (${DAY_PART_HOURS[h.best]}): new and hard topics are planned there.`
                    : `No time stands out yet: it needs ${BEST_MIN_SETS} sets at a time of day and a clear gap.`}
                </p>
              </>
            }
          </div>
        )}
        {fresh && (
          <div>
            <h3>How long you stay sharp{off(on.timeOfDay)}</h3>
            <p className="sm">
              About <b>{fmtMinutes(fresh.after)}</b> of study a day. After that your score is <b>{fresh.drop} %</b> lower.
            </p>
            <p className="sm mut">
              From {fresh.days} days, each set against your usual score in its subject.{' '}
              {h.best ? 'The plan goes by your best time of day.' : 'Longer days start with new and hard topics.'}
            </p>
          </div>
        )}
        {weeks.length > 0 && (
          <div>
            <h3>What you do of the plan{off(on.weekdays)}</h3>
            {
              <>
                <ul className="bars" aria-label="Share of the plan done by weekday">
                  {weeks.map((w) => (
                    <li key={w.day} title={`from ${w.days} days`}>
                      <span>{WEEKDAY[w.day]}</span>
                      <span className="track">
                        <span
                          className={`fill${w.share < 0.95 ? ' low' : ''}`}
                          style={{ width: `${Math.min(100, (w.share / 1.1) * 100)}%` }}
                        />
                      </span>
                      <span className="v">{Math.round(w.share * 100)} %</span>
                    </li>
                  ))}
                </ul>
                <p className="sm mut">Days under 95 % get a smaller plan; the rest moves to the days you do more.</p>
              </>
            }
          </div>
        )}
      </div>
      {(!h.parts.length || !weeks.length) && (
        <p className="sm mut">
          Still to come, once there is enough to go by:{' '}
          {[
            !h.parts.length && 'your best time of day (from sets the extension reads)',
            !weeks.length && `how much of the plan you do by weekday (from ${WEEKDAY_MIN_DAYS} study days on the same weekday)`,
          ]
            .filter(Boolean)
            .join(', ')}
          .
        </p>
      )}
    </section>
  );
}
