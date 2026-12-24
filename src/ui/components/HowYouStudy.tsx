import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { today } from '../../domain/dates';
import { SUBJECT, SUBJECTS, subtopicById, topicById } from '../../domain/syllabus';
import type { PlannerState } from '../../domain/types';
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
import { paceExtremes } from '../../engine/pace';

const sets = (n: number) => `${n} set${n === 1 ? '' : 's'}`;

/** What the planner has learned from your results and plans, and what of it the plan uses. */
/** `shown`: topics already listed elsewhere on the page (Needs work), left out of the hard topics here. */
export default function HowYouStudy({ state, shown = [] }: { state: PlannerState; shown?: string[] }) {
  const h = useMemo(() => logHabits(state), [state]);
  const hard = h.hard.filter((t) => !shown.includes(t.id));
  const weeks = useMemo(() => weekdayShares(state, today()), [state]);
  const on = learnSwitches(state);
  const paces = SUBJECTS.map((s) => {
    const own = [h.subjects.atplq?.[s.code], h.subjects.freetas?.[s.code]].filter((p) => !!p);
    const n = own.reduce((a, p) => a + p!.sets, 0);
    return { code: s.code, n, factor: n ? learnedPace(state, s.code) : null };
  }).filter((p) => p.factor != null);
  const maxPace = Math.max(2, ...paces.map((p) => p.factor!));
  const places = useMemo(() => paceExtremes(state), [state]);
  // the ones furthest off, the slowest first
  const extremes = places.slice(0, 7).sort((a, b) => b.by - a.by);
  const slower = (id: string) => places.find((x) => x.id === id && x.by >= 1.1)?.by;
  const off = (k: boolean) => (k ? '' : ' (not used: switched off in Settings)');

  return (
    <section className="card">
      <h2>How you study</h2>
      <p className="sm mut" style={{ maxWidth: '75ch' }}>
        Learned from your results and plans, and used to plan the next days. It gets better with every set the extension reads with its time
        and every set you save with minutes. <Link to="/settings">Change what is used</Link>
      </p>
      <div className="habits">
        <div>
          <h3>Your pace{off(on.pace)}</h3>
          {h.overall ? (
            <>
              <ul className="bars" aria-label="Minutes per question as a share of exam time">
                <li className="best">
                  <span>All</span>
                  <span className="track">
                    <span className="fill" style={{ width: `${(h.overall.factor / maxPace) * 100}%` }} />
                  </span>
                  <span className="v">{Math.round(h.overall.factor * 100)} %</span>
                </li>
                {paces.map((p) => (
                  <li key={p.code} title={`${SUBJECT[p.code].name}, ${sets(p.n)}`}>
                    <span>{SUBJECT[p.code].short}</span>
                    <span className="track">
                      <span className={`fill${p.n < 3 ? ' low' : ''}`} style={{ width: `${(p.factor! / maxPace) * 100}%` }} />
                    </span>
                    <span className="v">{Math.round(p.factor! * 100)} %</span>
                  </li>
                ))}
              </ul>
              <p className="sm mut">
                Time per question as a share of exam time, from {sets(h.overall.sets)} with minutes. Set sizes follow it.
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
                      {Math.abs(Math.round((x.by - 1) * 100))} %
                    </b>
                    <span>
                      <b>{SUBJECT[x.subject].short}</b> {x.id}{' '}
                      <span className="sm mut">{(subtopicById(x.id)?.subtopic ?? topicById(x.id)?.topic)?.title}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="sm mut">Time per question compared with the rest of the subject. Sets there get more or less time.</p>
            </>
          ) : (
            <p className="sm mut">
              Nothing stands out yet: a topic shows here once your time per question there differs clearly from its subject.
            </p>
          )}
        </div>

        <div>
          <h3>Hard for you</h3>
          {hard.length ? (
            <ul className="weak">
              {hard.slice(0, 6).map((t) => (
                <li key={t.id}>
                  <b className={t.pct != null && t.pct < 75 ? 'bad' : 'warn'}>{t.pct == null ? '–' : `${Math.round(t.pct)} %`}</b>
                  <span>
                    <b>{SUBJECT[t.subject].short}</b> {t.id}
                  </span>
                  <span className="sm mut">{slower(t.id) ? `${Math.round((slower(t.id)! - 1) * 100)} % slower` : sets(t.sets)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sm mut">
              {h.hard.length
                ? 'Your hard topics are the ones under Needs work above.'
                : 'Nothing stands out yet: a topic shows here once it is under 75 % or clearly slower than its subject.'}
            </p>
          )}
        </div>

        <div>
          <h3>Score by time of day{off(on.timeOfDay)}</h3>
          {h.parts.length ? (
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
          ) : (
            <p className="sm mut">Not enough data yet: it needs sets read by the extension, with the time you did them.</p>
          )}
        </div>

        <div>
          <h3>What you do of the plan{off(on.weekdays)}</h3>
          {weeks.length ? (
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
          ) : (
            <p className="sm mut">Not enough data yet: it needs {WEEKDAY_MIN_DAYS} past study days with a plan on the same weekday.</p>
          )}
        </div>
      </div>
    </section>
  );
}
