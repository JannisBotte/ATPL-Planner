import { Fragment, useEffect, useMemo, useState } from 'react';
import { daysBetween, fmtDate, today } from '../../domain/dates';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { PASS_MARK, SAFE_MARK, SUBJECT, SUBJECTS, topicById } from '../../domain/syllabus';
import type { SubjectCode, SubjectStatus } from '../../domain/types';
import { buildModel, coverageOf } from '../../engine/model';
import { scoreTrend, TREND_DAYS, weakTopics } from '../../engine/insights';
import { hadSoFar, hadSubs, onlyTaught, practice, subjectStatusOn, taughtTopics, phaseOf } from '../../engine/phases';
import { availableTopics } from '../../engine/planner';
import { reviewForecast, reviewsPaused } from '../../engine/review';
import { subtopicScores } from '../../engine/subtopicScores';
import { useStore } from '../../store/useStore';
import Hero from '../components/Hero';
import HowYouStudy from '../components/HowYouStudy';
import LbaTodayCard from '../components/LbaTodayCard';
import CourseCard from '../components/CourseCard';
import WrongCard from '../components/WrongCard';
import ProgressCharts from '../components/ProgressCharts';
import Icon from '../components/Icon';
import Ring from '../components/Ring';
import SubjectTiles from '../components/SubjectTiles';
import TopicNotes from '../components/TopicNotes';
import Sparkline from '../components/Sparkline';
import { usePlanner } from '../hooks';
import { scrollWhenThere } from '../scroll';
import { TIP } from '../tips';
import { subjectGroup } from '../labels';

const pct = (v: number | null) => (v == null ? '–' : `${Math.round(v)} %`);
const cls = (v: number | null) => (v == null ? '' : v < PASS_MARK ? 'bad' : v >= SAFE_MARK ? 'ok' : 'warn');

/** The subject's score over the last weeks, with your exam scores, when there is something to draw. */
function Trend({ code }: { code: SubjectCode }) {
  const s = usePlanner();
  const t = useMemo(() => scoreTrend(s, code, today()), [s, code]);
  if (!t.points.length && !t.exams.length) return <p className="sm mut">No scored practice in the last {TREND_DAYS} days yet.</p>;
  const d = t.last7 != null && t.prev7 != null ? t.last7 - t.prev7 : null;
  return (
    <div className="trend">
      {t.points.length + t.exams.length > 1 && (
        <Sparkline trend={t} label={`${SUBJECT[code].short} score over the last ${TREND_DAYS} days`} />
      )}
      <div className="trend-txt">
        {t.last7 != null && (
          <>
            <span className="sm mut">Last 7 days</span>
            <b className={cls(t.last7)}>
              {pct(t.last7)}
              {d ? (
                <span className={`delta ${d > 0 ? 'up' : 'down'}`}>
                  {' '}
                  {d > 0 ? '▲' : '▼'} {Math.abs(d)}
                </span>
              ) : null}
            </b>
          </>
        )}
        {t.exams.length > 0 && (
          <span className="sm mut">
            <span className="spark-key">◆</span> exams
          </span>
        )}
      </div>
    </div>
  );
}

/** Opens a set of your own in this topic. */
const PractiseLink = ({ topic }: { topic: string }) => (
  <Link className="pr-go" to={`/practise?topic=${topic}`} aria-label={`Practise ${topic}`}>
    <Icon name="play" />
    Practise
  </Link>
);

const allSubs = (t: { id: string; subtopics: { id: string }[] }) => (t.subtopics.length ? t.subtopics.map((x) => x.id) : [t.id]);

/** The page in three parts, so each stays short. */
const PARTS = [
  { id: 'subjects', label: 'Subjects' },
  { id: 'work', label: 'To work on' },
  { id: 'you', label: 'Your pace' },
] as const;

export default function Subjects() {
  const s = usePlanner();
  const setStatus = useStore((x) => x.setSubjectStatus);
  const setHad = useStore((x) => x.setHad);
  const setHadMany = useStore((x) => x.setHadMany);
  // the topic whose subtopics are shown to tick
  const [ticking, setTicking] = useState<string | null>(null);
  const m = useMemo(() => buildModel(s, null), [s]);
  const ft = useMemo(() => buildModel(s, null, 'freetas'), [s]);
  const cfModel = useMemo(() => buildModel(s, today()), [s]);
  const subScores = useMemo(() => subtopicScores(s.logs), [s.logs]);
  const [open, setOpen] = useState<SubjectCode | null>(null);
  // a topic picked under "Needs work": its subject opens and the page scrolls to it
  const [focus, setFocus] = useState<string | null>(null);
  const show = (code: SubjectCode, topic: string) => {
    setOpen(code);
    setFocus(topic);
    setParams({}, { replace: true });
    scrollWhenThere(`topic-${topic}`, 'center');
  };
  const weak = useMemo(() => weakTopics(s, 5, m, today()), [s, m]);
  const paused = reviewsPaused(s, today());
  const after = phaseOf(today(), s).phase === 'after';
  const coming = useMemo(() => reviewForecast(s, today(), 7), [s]);
  const [allComing, setAllComing] = useState(false);
  const seen = SUBJECTS.reduce((a, x) => a + m.subjects[x.code].seen, 0);
  const total = SUBJECTS.reduce((a, x) => a + m.subjects[x.code].total, 0);
  const ready = SUBJECTS.filter((x) => {
    const sm = m.subjects[x.code];
    return (
      sm.seen >= sm.total * s.settings.coverageTarget * 0.95 &&
      (sm.score ?? 0) >= SAFE_MARK &&
      sm.mocks.slice(-2).length === 2 &&
      sm.mocks.slice(-2).every((k) => k.pct >= SAFE_MARK)
    );
  }).length;
  const [params, setParams] = useSearchParams();
  const table = params.get('view') === 'table';
  const part = PARTS.find((x) => x.id === params.get('show'))?.id ?? 'subjects';
  // a link from the search or an exam opens a subject, or one of its topics
  const { key } = useLocation();
  useEffect(() => {
    const code = SUBJECTS.find((x) => x.code === params.get('open'))?.code;
    if (!code) return;
    const topic = SUBJECT[code].topics.find((t) => t.id === params.get('topic'))?.id ?? null;
    setOpen(code);
    setFocus(topic);
    if (topic) scrollWhenThere(`topic-${topic}`, 'center');
    else scrollWhenThere(`subj-${code}`);
    // only when a link was followed, not on every change of the address
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const statusOf = (code: SubjectCode) => s.subjectStatus[code] ?? subjectStatusOn(s, code, today());
  const statusSelect = (code: SubjectCode) => (
    <select
      className="subj-status"
      value={statusOf(code)}
      onChange={(e) => setStatus(code, e.target.value as SubjectStatus)}
      aria-label={`${SUBJECT[code].short} status`}
    >
      <option value="notStarted">To come</option>
      <option value="inClass">In class now</option>
      <option value="finished">Finished</option>
    </select>
  );
  // a subject opened: its score over time and every topic, the same in both views
  const detail = (code: SubjectCode) => {
    const x = SUBJECT[code];
    // in class, only topics you have had get questions: from a lesson, from practice, or ticked here
    const ticks = statusOf(code) === 'inClass' && onlyTaught(s, code, today());
    const had = new Set(ticks ? availableTopics(s, code, today()) : []);
    const parts = hadSoFar(s, today());
    const lessons = taughtTopics(s, today());
    const { own } = practice(s.logs);
    /** Why a topic is ticked although you did not tick it. */
    const why = (id: string) =>
      !had.has(id) || Object.keys(s.settings.taughtTopics ?? {}).some((x) => x.startsWith(id))
        ? null
        : lessons.has(id)
          ? `lesson on ${fmtDate(lessons.get(id)!)}`
          : own.has(id)
            ? `you chose it for a test on ${fmtDate(own.get(id)!)}`
            : null;
    return (
      <>
        <Trend code={x.code} />
        {ticks && (
          <p className="sm mut had-note">
            <b>What have you had in class?</b> Only what is ticked gets questions, until the subject is Finished. Lessons with topics in the
            Timetable tick themselves.{' '}
            <button type="button" className="link" onClick={() => setHadMany(Object.fromEntries(x.topics.map((t) => [t.id, allSubs(t)])))}>
              Tick all
            </button>{' '}
            ·{' '}
            <button type="button" className="link" onClick={() => setHadMany(Object.fromEntries(x.topics.map((t) => [t.id, []])))}>
              Untick all
            </button>
          </p>
        )}
        <div className="subj-topics">
          <table>
            <thead>
              <tr>
                {ticks && <th className="had">Had</th>}
                <th>Topic</th>
                <th>
                  <span data-tip={TIP.seen}>Seen</span>
                </th>
                <th className="r">
                  <span data-tip={TIP.topicScore}>Score</span>
                </th>
                <th className="r">
                  <span data-tip={TIP.openWrong}>Open wrong</span>
                </th>
                <th className="r">Last</th>
              </tr>
            </thead>
            <tbody>
              {x.topics.map((t) => {
                const tm = m.topics[t.id];
                return (
                  <tr
                    key={t.id}
                    id={`topic-${t.id}`}
                    className={`${focus === t.id ? 'topic-focus' : ''}${ticks && !had.has(t.id) ? ' not-had' : ''}`}
                  >
                    {ticks && (
                      <td className="had">
                        <input
                          type="checkbox"
                          id={`had-${t.id}`}
                          checked={had.has(t.id)}
                          ref={(el) => {
                            if (el) el.indeterminate = parts.partial.has(t.id) && had.has(t.id);
                          }}
                          onChange={() => setHad(t.id, had.has(t.id) && !parts.partial.has(t.id) ? [] : allSubs(t))}
                          aria-label={`${t.id} had in class`}
                        />
                      </td>
                    )}
                    <td className="st-name">
                      {ticks ? (
                        <label htmlFor={`had-${t.id}`}>
                          <b>{t.id}</b> {t.title}
                        </label>
                      ) : (
                        <span>
                          <b>{t.id}</b> {t.title}
                        </span>
                      )}
                      <span className="st-acts">
                        <TopicNotes topics={[t.id]} compact />
                        <PractiseLink topic={t.id} />
                      </span>
                      {t.subtopics.some((x) => subScores[x.id]) && (
                        <span className="sub-scores sm">
                          {t.subtopics
                            .filter((x) => subScores[x.id])
                            .map((x) => (
                              <span key={x.id} title={`${x.title}: last ${subScores[x.id].questions} questions`}>
                                {x.code} {x.title} <b className={cls(subScores[x.id].pct)}>{subScores[x.id].pct} %</b>
                              </span>
                            ))}
                        </span>
                      )}
                      {ticks && why(t.id) && <span className="had-why sm mut">{why(t.id)}</span>}
                      {ticks && parts.unsure.has(t.id) && (
                        <span className="had-why sm unsure">Practised, but had in class? Tick it if so.</span>
                      )}
                      {ticks && t.subtopics.length > 1 && (
                        <button
                          type="button"
                          className="link sm had-more"
                          aria-expanded={ticking === t.id}
                          onClick={() => setTicking(ticking === t.id ? null : t.id)}
                        >
                          {hadSubs(t.id, had.has(t.id), parts).length} of {t.subtopics.length} subtopics had
                          <Icon name="chevron" className="icon inline" />
                        </button>
                      )}
                      {ticks && ticking === t.id && (
                        <ul className="had-subs">
                          {t.subtopics.map((x) => {
                            const now = hadSubs(t.id, had.has(t.id), parts);
                            return (
                              <li key={x.id}>
                                <label>
                                  <input
                                    type="checkbox"
                                    checked={now.includes(x.id)}
                                    onChange={(e) => setHad(t.id, e.target.checked ? [...now, x.id] : now.filter((id) => id !== x.id))}
                                  />
                                  <span>
                                    <b>{x.id}</b> {x.title}
                                  </span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </td>
                    <td data-label="Seen">
                      <div className="barx">
                        <i style={{ width: `${coverageOf(tm) * 100}%` }} />
                      </div>
                      <span className="sm mut">
                        {Math.round(tm.seen)} / {tm.total}
                      </span>
                    </td>
                    <td data-label="Score" className={`r ${cls(tm.score)}`}>
                      {pct(tm.score)}
                    </td>
                    <td data-label="Wrong" className="r">
                      {tm.wrongOpen || '–'}
                    </td>
                    <td data-label="Last" className="r">
                      {tm.lastPractice ? fmtDate(tm.lastPractice) : '–'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </>
    );
  };
  // in the tiles the subject's own figures stand above that
  const tileDetail = (code: SubjectCode) => {
    const x = SUBJECT[code];
    const sm = m.subjects[code];
    const f = ft.subjects[code];
    return (
      <>
        <div className="shd">
          <h3>
            <b data-sg={subjectGroup(code)}>{x.short}</b> {x.code} {x.name}
          </h3>
          <label className="tile-class sm">
            <span data-tip={TIP.inClass}>In class</span> {statusSelect(code)}
          </label>
        </div>
        <dl className="tile-figs">
          <div>
            <dt data-tip={TIP.seen}>ATPLQ seen</dt>
            <dd>
              {Math.round(sm.seen).toLocaleString('en-GB')} <small>of {sm.total.toLocaleString('en-GB')}</small>
            </dd>
          </div>
          <div>
            <dt data-tip={TIP.score}>Score</dt>
            <dd className={cls(sm.score)}>{pct(sm.score)}</dd>
          </div>
          {f.seen > 0 && (
            <div>
              <dt data-tip={TIP.freetas}>FreeTAS</dt>
              <dd>
                {pct(f.score)} <small>{Math.round(f.seen)} questions</small>
              </dd>
            </div>
          )}
          {sm.mocks.length > 0 && (
            <div>
              <dt data-tip={TIP.mocks}>Mocks</dt>
              <dd>
                {sm.mocks.length} <small>best {Math.max(...sm.mocks.map((k) => k.pct))} %</small>
              </dd>
            </div>
          )}
          {sm.lastPractice && (
            <div>
              <dt data-tip={TIP.lastPractised}>Last practised</dt>
              <dd>{fmtDate(sm.lastPractice)}</dd>
            </div>
          )}
        </dl>
        {detail(code)}
      </>
    );
  };
  return (
    <main>
      <Hero page="/subjects">
        <h1>Progress</h1>
        <p className="lede">
          Counted from your results in <Link to="/history">History</Link>.
        </p>
      </Hero>
      <section className="panel" aria-label="Progress in figures">
        <div className="panel-day">
          <Ring value={seen / Math.max(1, total)} size={72} width={8}>
            <b>
              {seen > 0 && seen / total < 0.01 ? '<1' : Math.round((seen / Math.max(1, total)) * 100)}
              <small>%</small>
            </b>
          </Ring>
          <div className="panel-text">
            <span className="panel-k" data-tip={TIP.seen}>
              ATPLQ seen
            </span>
            <b className="panel-v">{Math.round(seen).toLocaleString('en-GB')}</b>
            <small>
              of {total.toLocaleString('en-GB')}
              <span className="panel-kind"> questions</span>
            </small>
          </div>
        </div>
        <div className="panel-part">
          <div className="panel-text">
            <span className="panel-k" data-tip={TIP.examReady}>
              Exam&#8209;ready
            </span>
            <b className="panel-v">
              {ready} <small>of 13</small>
            </b>
            <small>subjects</small>
          </div>
        </div>
      </section>
      <div className="seg parts" role="group" aria-label="Part of the page">
        {PARTS.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={part === x.id}
            onClick={() => setParams(x.id === 'subjects' ? {} : { show: x.id }, { replace: true })}
          >
            {x.label}
          </button>
        ))}
      </div>
      {part === 'subjects' && (
        <>
          <LbaTodayCard model={m} />
          <section className="subjects">
            <div className="shd">
              <h2>Your subjects</h2>
              <div className="seg" role="group" aria-label="Show as">
                <button type="button" aria-pressed={!table} onClick={() => setParams({}, { replace: true })}>
                  Tiles
                </button>
                <button type="button" aria-pressed={table} onClick={() => setParams({ view: 'table' }, { replace: true })}>
                  Table
                </button>
              </div>
            </div>
            {table ? (
              <section className="card" style={{ overflowX: 'auto' }}>
                <table className="subj-table">
                  <thead>
                    <tr>
                      <th>Subject</th>
                      <th>
                        <span data-tip={TIP.inClass}>In class</span>
                      </th>
                      <th>
                        <span data-tip={TIP.seen}>ATPLQ seen</span>
                      </th>
                      <th className="r">
                        <span data-tip={TIP.score}>Score</span>
                      </th>
                      <th className="r">
                        <span data-tip={TIP.freetas}>FreeTAS</span>
                      </th>
                      <th className="r">
                        <span data-tip={TIP.mocks}>Mocks</span>
                      </th>
                      <th className="r">
                        <span data-tip={TIP.lastPractised}>Last practised</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {SUBJECTS.map((x) => {
                      const sm = m.subjects[x.code];
                      const f = ft.subjects[x.code];
                      return (
                        <Fragment key={x.code}>
                          <tr className="subj-row" id={`subj-${x.code}`}>
                            <td className="subj-name">
                              <button
                                className="link"
                                onClick={() => setOpen(open === x.code ? null : x.code)}
                                aria-expanded={open === x.code}
                              >
                                <b data-sg={subjectGroup(x.code)}>{x.short}</b>
                              </button>{' '}
                              <span className="sm mut">
                                {x.code} {x.name}
                              </span>
                            </td>
                            <td data-label="In class">{statusSelect(x.code)}</td>
                            <td data-label="ATPLQ seen">
                              <div className="barx" title={`${Math.round(sm.seen)} of ${sm.total}`}>
                                <i style={{ width: `${(sm.seen / Math.max(1, sm.total)) * 100}%` }} />
                              </div>
                              <span className="sm mut">
                                {Math.round(sm.seen)} / {sm.total}
                              </span>
                            </td>
                            <td className={`r ${cls(sm.score)}${sm.score == null ? ' empty' : ''}`} data-label="Score">
                              <b>{pct(sm.score)}</b>
                            </td>
                            <td className={`r nowrap ${cls(f.score)}${f.seen ? '' : ' empty'}`} data-label="FreeTAS">
                              {f.seen ? `${Math.round(f.seen)} · ${pct(f.score)}` : '–'}
                            </td>
                            <td className={`r${sm.mocks.length ? '' : ' empty'}`} data-label="Mocks">
                              {sm.mocks.length ? `${sm.mocks.length} · best ${Math.max(...sm.mocks.map((k) => k.pct))} %` : '–'}
                            </td>
                            <td className={`r nowrap${sm.lastPractice ? '' : ' empty'}`} data-label="Last practised">
                              {sm.lastPractice ? fmtDate(sm.lastPractice) : '–'}
                            </td>
                          </tr>
                          {open === x.code && (
                            <tr className="subj-open">
                              <td colSpan={7}>{detail(x.code)}</td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            ) : (
              <SubjectTiles model={m} open={open} onOpen={setOpen} detail={tileDetail} />
            )}
            <p className="sm mut subj-foot">
              Exam-ready: {Math.round(s.settings.coverageTarget * 100)} % of the ATPLQ filter seen, the score and the last 2 mocks at
              85&nbsp;% or more. The pass mark is 75&nbsp;%; the rest is your margin. Question totals are estimates until the extension
              reads ATPLQ, or you enter them under Setup.
            </p>
          </section>
        </>
      )}
      {part === 'work' && (
        <>
          <div className="pair">
            {weak.length > 0 && (
              <section className="card" id="find-weak">
                <h2>Needs work</h2>
                <p className="sm mut">Your lowest recent scores. The plan brings them back.</p>
                <ul className="weak">
                  {weak.map((w) => (
                    <li key={w.id}>
                      <b className={cls(w.score)}>{w.score} %</b>
                      <span className="weak-bar" aria-hidden="true">
                        <i className={cls(w.score)} style={{ width: `${w.score}%` }} />
                        <i className="mark" style={{ left: `${PASS_MARK}%` }} />
                      </span>
                      <button className="link weak-go" onClick={() => show(w.subject, w.id)} title="Show this topic">
                        <b data-sg={subjectGroup(w.subject)}>{SUBJECT[w.subject].short}</b> {w.id} {w.title}
                      </button>
                      <span className="sm mut">
                        {w.sub ? `mostly ${w.sub.title}` : w.lastPractice ? `last ${fmtDate(w.lastPractice)}` : ''}
                      </span>
                      <PractiseLink topic={w.sub?.id ?? w.id} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <WrongCard />
          </div>
          {paused ? (
            <section className="card" id="find-reviews">
              <h2>Coming reviews</h2>
              <p className="sm mut">
                {after
                  ? 'All exams are written: nothing to repeat.'
                  : 'They pause in the mock weeks: mocks and your wrong answers take their place.'}
              </p>
            </section>
          ) : (
            <ComingReviews coming={coming} all={allComing} onAll={() => setAllComing(true)} onShow={show} />
          )}
          <YourNotes onShow={show} />
        </>
      )}
      {part === 'you' && (
        <>
          <CourseCard model={cfModel} />
          <ProgressCharts state={s} />
          <HowYouStudy state={s} />
        </>
      )}
    </main>
  );
}

const dayName = (d: string, i: number) => (i === 0 ? 'Today' : new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short' }));

function ComingReviews({
  coming,
  all,
  onAll,
  onShow,
}: {
  coming: ReturnType<typeof reviewForecast>;
  all: boolean;
  onAll: () => void;
  onShow: (code: SubjectCode, topic: string) => void;
}) {
  const t = today();
  // a tapped day shows only its topics; overdue ones belong to today
  const [day, setDay] = useState<string | null>(null);
  const list = day ? coming.topics.filter((c) => (day === t ? c.due <= t : c.due === day)) : coming.topics;
  const shown = all || day ? list : list.slice(0, 5);
  return (
    <section className="card" id="find-reviews">
      <h2>Coming reviews</h2>
      <p className="sm mut">
        The next 7 days, overdue ones today. <Link to="/settings#set-reviews">Change how often</Link>
      </p>
      <div className="coming" role="group" aria-label="Reviews per day">
        {coming.days.map((d, i) => (
          <button
            key={d.date}
            type="button"
            className={`cday${i === 0 ? ' today' : ''}${d.topics ? ' has' : ''}`}
            aria-label={`${dayName(d.date, i)}: ${d.topics} topic${d.topics === 1 ? '' : 's'}`}
            aria-pressed={day === d.date}
            disabled={!d.topics}
            onClick={() => setDay(day === d.date ? null : d.date)}
          >
            <span>{dayName(d.date, i)}</span>
            <b>{d.topics}</b>
          </button>
        ))}
      </div>
      {day && (
        <p className="sm mut">
          {dayName(day, day === t ? 0 : 1)}: {list.length} topic{list.length === 1 ? '' : 's'}.{' '}
          <button type="button" className="link" onClick={() => setDay(null)}>
            Show all days
          </button>
        </p>
      )}
      {coming.topics.length === 0 ? (
        <p className="sm mut">Nothing due this week. Topics join once you practise them or have a lesson.</p>
      ) : (
        <ul className="coming-list">
          {shown.map((c) => (
            <li key={c.topic}>
              <span>
                <button className="link weak-go" onClick={() => onShow(c.subject, c.topic)} title="Show this topic">
                  <b data-sg={subjectGroup(c.subject)}>{SUBJECT[c.subject].short}</b> {c.topic} {c.title}
                </button>
                <span className="sm mut">
                  {c.afterLesson ? 'after a lesson' : `review ${c.step + 1} of ${c.steps}`}
                  {c.lastPct != null ? ` · ${c.lastPct} % last time` : ''}
                </span>
              </span>
              <span className={`when${c.overdue ? ' warn' : ''}`}>
                {c.overdue
                  ? `${c.overdue} day${c.overdue > 1 ? 's' : ''} overdue`
                  : c.due === t
                    ? 'today'
                    : daysBetween(t, c.due) === 1
                      ? 'tomorrow'
                      : fmtDate(c.due)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!all && !day && coming.topics.length > shown.length && (
        <button type="button" className="link" onClick={onAll}>
          Show all {coming.topics.length}
        </button>
      )}
    </section>
  );
}

/** All your topic notes in one place, grouped by subject: to read before a progress test or the LBA. */
function YourNotes({ onShow }: { onShow: (code: SubjectCode, topic: string) => void }) {
  const notes = useStore((x) => x.notes);
  const list = Object.entries(notes ?? {})
    .filter(([, n]) => n.text.trim())
    .map(([id, n]) => ({ id, ...n, found: topicById(id) }))
    .filter((n) => n.found);
  if (!list.length) return null;
  const bySubject = SUBJECTS.map((x) => ({
    code: x.code,
    items: list.filter((n) => n.found!.subject.code === x.code).sort((a, b) => b.at.localeCompare(a.at)),
  })).filter((g) => g.items.length);
  return (
    <details className="card your-notes" id="find-notes">
      <summary>
        <h2>Your notes ({list.length})</h2>
        <span className="sm mut">to read before a test</span>
      </summary>
      {bySubject.map((g) => (
        <section key={g.code}>
          <h3>
            <b data-sg={subjectGroup(g.code)}>{SUBJECT[g.code].short}</b> {SUBJECT[g.code].name}
          </h3>
          <ul>
            {g.items.map((n) => (
              <li key={n.id}>
                <button className="link weak-go" onClick={() => onShow(g.code, n.id)} title="Show this topic">
                  <b>{n.id}</b> {n.found!.topic.title}
                </button>
                <p>{n.text}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </details>
  );
}
