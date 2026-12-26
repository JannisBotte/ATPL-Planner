import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { addDays, daysBetween, fmtDate, today } from '../../domain/dates';
import { uid } from '../../domain/id';
import { PASS_MARK, SAFE_MARK, SUBJECT, SUBJECTS } from '../../domain/syllabus';
import type { Exam, ExamKind, PlannerState, SubjectCode } from '../../domain/types';
import { examReadiness, lbaForecast, PACE_DAYS, ptForecast, ptStart, type LbaEstimate, type Readiness } from '../../engine/insights';
import { buildModel, type Model } from '../../engine/model';
import {
  blockScores,
  examBoost,
  examSubjects,
  lbaEntries,
  lbaPeriods,
  type LbaPeriod,
  progressTests,
  ptBlocks,
  withScores,
  type PtBlock,
} from '../../engine/phases';
import { isCumulativePt } from '../../domain/freetasPts';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';
import Hero from '../components/Hero';
import { offerUndo } from '../undo';
import { examGap } from '../../engine/examGap';
import Icon from '../components/Icon';
import SubjectPicker from '../components/SubjectPicker';
import { PaceRow } from '../components/CourseCard';
import DateInput from '../components/DateInput';
import { subjectGroup } from '../labels';

const blank = (kind: ExamKind): Exam => ({
  id: uid('e'),
  kind,
  name: kind === 'pt' ? 'PT' : 'LBA day 1',
  date: addDays(today(), 30),
  endDate: addDays(today(), 30),
  subjects: [],
  prepDays: kind === 'pt' ? 5 : 0,
});

const KIND: Record<ExamKind, string> = { pt: 'Progress test', lba: 'LBA exam' };
const shorts = (cs: string[]) => cs.map((c) => SUBJECT[c as keyof typeof SUBJECT]?.short ?? c).join(', ');

const ALL_TESTS = 'This test asks everything from the progress tests before it.';

/** What the plan assumes while the subjects of an exam are not known yet. */
function guessLine(s: PlannerState, e: Exam) {
  const { subjects } = examSubjects(s, e);
  if (isCumulativePt(e.name)) return ALL_TESTS;
  if (e.kind === 'lba')
    return `Until you know, the plan gets every subject not set for another LBA day ready for this one (${subjects.length} subjects).`;
  return subjects.length
    ? `Until you know, the plan assumes the subjects taught since the last test: ${shorts(subjects)} (from your timetable).`
    : 'Until you know, the plan cannot tell which subjects: no lessons in the timetable before it.';
}

function ExamForm({ initial, onDone }: { initial: Exam; onDone: () => void }) {
  const upsert = useStore((s) => s.upsertExam);
  const remove = useStore((s) => s.removeExam);
  const s = usePlanner();
  const [e, setE] = useState(initial);
  const [known, setKnown] = useState(initial.subjects.length > 0);
  const set = (p: Partial<Exam>) => setE((x) => ({ ...x, ...p }));
  return (
    <form
      className="card exam-form"
      onSubmit={(ev) => {
        ev.preventDefault();
        upsert({ ...e, subjects: known ? e.subjects : [], endDate: e.endDate < e.date ? e.date : e.endDate });
        onDone();
      }}
    >
      <h2>{initial.name && s.exams.some((x) => x.id === initial.id) ? `Edit ${initial.name}` : `New ${KIND[e.kind].toLowerCase()}`}</h2>
      <div className="grid">
        <label className="f">
          Name
          <input value={e.name} maxLength={30} onChange={(x) => set({ name: x.target.value })} />
        </label>
        <label className="f">
          From
          <DateInput value={e.date} onChange={(d) => set({ date: d, endDate: d > e.endDate ? d : e.endDate })} />
        </label>
        <label className="f">
          To
          <DateInput value={e.endDate} min={e.date} onChange={(d) => set({ endDate: d })} />
        </label>
        {e.kind === 'pt' && (
          <>
            <label className="f">
              Prep days before
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={42}
                value={e.prepDays}
                onChange={(x) => set({ prepDays: +x.target.value })}
              />
            </label>
            <label className="f">
              During prep
              <select value={e.noSchoolDuringPrep ? '1' : '0'} onChange={(x) => set({ noSchoolDuringPrep: x.target.value === '1' })}>
                <option value="0">School as usual</option>
                <option value="1">No school: full study days</option>
              </select>
            </label>
          </>
        )}
      </div>
      <div className="field" style={{ marginTop: 14 }}>
        <span className="lbl">Subjects</span>
        <div className="seg" role="group" aria-label="Subjects known">
          <button type="button" aria-pressed={known} onClick={() => setKnown(true)}>
            I know them
          </button>
          <button type="button" aria-pressed={!known} onClick={() => setKnown(false)}>
            Not known yet
          </button>
        </div>
        {known ? (
          <SubjectPicker value={e.subjects} onChange={(subjects) => set({ subjects })} />
        ) : (
          <p className="sm mut">
            {guessLine(s, { ...e, subjects: [] })}
            {isCumulativePt(e.name) ? '' : ' Set them here once you know.'}
          </p>
        )}
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="pri" type="submit">
          Save
        </button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
        {s.exams.some((x) => x.id === initial.id) && (
          <button
            type="button"
            className="danger ghost push"
            onClick={() => {
              const was = s.exams.filter((x) => x.id === initial.id);
              remove(initial.id);
              offerUndo(`${initial.name} removed.`, () => was.forEach(useStore.getState().upsertExam));
              onDone();
            }}
          >
            Remove
          </button>
        )}
      </div>
    </form>
  );
}

const LEVEL: Record<Readiness, string> = { ready: 'ready', close: 'nearly', behind: 'behind', open: 'not started' };
const LEVELS: Readiness[] = ['ready', 'close', 'behind', 'open'];
const countdown = (days: number) => (days < 0 ? 'running' : days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`);
/** The days to an exam, as a small chip. */
export const Countdown = ({ days }: { days: number }) => <b className="countdown">{countdown(days)}</b>;
const range = (a: string, b: string) => (a === b ? fmtDate(a) : `${fmtDate(a)} – ${fmtDate(b)}`);

/** Per subject of an upcoming exam: your score and how much of its bank you have seen. A tap opens the subject. */
function Standing({ exam, models, before }: { exam: Exam; models: { atplq: Model; freetas: Model }; before?: string }) {
  const s = usePlanner();
  const rows = examReadiness(s, exam, models, before);
  if (!rows.length) return null;
  const by = LEVELS.map((l) => [l, rows.filter((r) => r.level === l).length] as const).filter(([, n]) => n > 0);
  const started = rows.filter((r) => r.level !== 'open');
  const open = rows.filter((r) => r.level === 'open');
  return (
    <div className="stand">
      {started.length > 0 && (
        <ul className="stand-grid">
          {started.map((r) => {
            const seen = r.coverage > 0 && r.coverage < 0.01 ? '<1' : Math.round(r.coverage * 100);
            const score = r.score == null ? null : Math.round(r.score);
            return (
              <li key={r.code}>
                <Link
                  to={`/subjects?open=${r.code}`}
                  className={`stand-it lv-${r.level}`}
                  aria-label={`${SUBJECT[r.code].name}: ${LEVEL[r.level]}, ${seen} % seen, ${score == null ? 'no score yet' : `score ${score} %`}`}
                  title={`${SUBJECT[r.code].name}: ${LEVEL[r.level]}`}
                >
                  <b data-sg={subjectGroup(r.code)}>{SUBJECT[r.code].short}</b>
                  <b className={`stand-score ${score == null ? '' : score < PASS_MARK ? 'bad' : score >= SAFE_MARK ? 'ok' : 'warn'}`}>
                    {score == null ? '–' : <>{score}&nbsp;%</>}
                  </b>
                  <span className="stand-bar" aria-hidden="true">
                    <i style={{ width: `${r.coverage * 100}%` }} />
                  </span>
                  <span className="stand-sub">
                    {seen} % seen
                    {r.mocks != null && <span>mocks {Math.round(r.mocks)}&nbsp;%</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {open.length > 0 && (
        <p className="exam-subjects">
          {started.length > 0 && <span className="sm mut">Not started</span>}
          {open.map((r) => (
            <Link key={r.code} to={`/subjects?open=${r.code}`} className="subj" data-sg={subjectGroup(r.code)} title={SUBJECT[r.code].name}>
              {SUBJECT[r.code].short}
            </Link>
          ))}
        </p>
      )}
      <p className="sm mut stand-sum">
        <b>{by.map(([l, n]) => `${n} ${LEVEL[l]}`).join(' · ')}</b>
        {' · '}
        {!started.length
          ? 'no results yet'
          : exam.kind === 'lba'
            ? 'score and ATPLQ questions seen'
            : before
              ? 'score and ATPLQ seen of the topics you have had'
              : 'score and FreeTAS seen'}
      </p>
    </div>
  );
}

const DateBlock = ({ d, kind }: { d: string; kind: ExamKind }) => (
  <div className={`exam-date kind-${kind}`} aria-hidden="true">
    <b>{new Date(d + 'T12:00:00').getDate()}</b>
    <span>{new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { month: 'short' })}</span>
  </div>
);

/** Will you see the test's questions by its first day? One line, the subjects folded away. */
function PtPace({ b, start, model }: { b: PtBlock; start: string | null; model: Model }) {
  const s = usePlanner();
  const t = today();
  const f = useMemo(() => ptForecast(s, t, { from: b.from, subjects: b.subjects, name: b.name }, model), [s, t, b, model]);
  if (start !== t)
    return start ? <p className="sm mut pt-pace">FreeTAS for it starts around {fmtDate(start)}. Until then ATPLQ only.</p> : null;
  if (!f) return null;
  const rows = f.rows.filter((r) => r.status === 'onTrack' || r.status === 'behind');
  if (!rows.length) return null;
  const behind = rows.filter((r) => r.status === 'behind');
  return (
    <details className="pt-pace">
      <summary>
        {behind.length ? (
          <>
            <span className="chip-s behind">Behind</span> in FreeTAS: {behind.map((r) => SUBJECT[r.subject].short).join(', ')}
          </>
        ) : (
          <>
            <span className="chip-s onTrack">On pace</span> to see its FreeTAS questions by {fmtDate(f.deadline)}
          </>
        )}
      </summary>
      <p className="sm mut">
        FreeTAS, the school’s bank: new questions needed per study day ({f.days} to go) to see all of them by the test, against what you did
        per study day in the last {PACE_DAYS} days.
      </p>
      <ul className="cf-list">
        {rows.map((r) => (
          <PaceRow key={r.subject} r={r} deadline={f.deadline} />
        ))}
      </ul>
    </details>
  );
}

/** A progress test as one card; a test over several days lists its days, each with its own Edit, folded away. */
function PtCard({ b, models, onEdit }: { b: PtBlock; models: { atplq: Model; freetas: Model }; onEdit: (e: Exam) => void }) {
  const s = usePlanner();
  // the days as entered (their subjects not guessed)
  const days = b.days.map((d) => s.exams.find((x) => x.id === d.id) ?? d);
  const own = [...new Set(days.flatMap((d) => d.subjects))];
  // the last test asks all the tests before it, entered or not
  const everything = !own.length && isCumulativePt(b.name);
  const set = everything ? b.subjects : own;
  const first = days[0];
  const multi = days.length > 1;
  const whole: Exam = { ...first, name: b.name, date: b.from, endDate: b.to, subjects: set };
  const prep = Math.max(...days.map((d) => d.prepDays));
  // FreeTAS for a test runs only in the days before it: until then a pace would only ever read "behind"
  const t = today();
  const model = useMemo(() => buildModel(s, t, 'freetas'), [s, t]);
  const start = useMemo(() => {
    const pt = progressTests(s).find((e) => e.date === b.from);
    return pt ? ptStart(s, t, pt, model) : null;
  }, [s, t, b, model]);
  return (
    <li className="card exam-item kind-pt">
      <DateBlock d={b.from} kind="pt" />
      <div className="exam-main">
        <div className="exam-title">
          <h3>{b.name}</h3>
          <span className="sm mut">
            {range(b.from, b.to)} · <Countdown days={daysBetween(today(), b.from)} />
            {multi ? ` · ${days.length} exam days` : ''}
            {prep > 0 ? ` · ${prep} prep days${first.noSchoolDuringPrep ? ', no school' : ''}` : ''}
          </span>
        </div>
        {set.length ? (
          <>
            {everything && <p className="sm mut">{ALL_TESTS}</p>}
            <Standing exam={whole} models={models} before={start === t ? undefined : t} />
            <PtPace b={b} start={start} model={model} />
          </>
        ) : (
          <p className="exam-unknown">
            <Icon name="info" />
            <span>
              <b>Subjects not known yet.</b> {guessLine(s, first)}{' '}
              <button type="button" className="link" onClick={() => onEdit(first)}>
                Set subjects
              </button>
            </span>
          </p>
        )}
        {multi && (
          <details className="lba-days">
            <summary>Days and subjects ({days.length})</summary>
            <ul>
              {days.map((d) => (
                <li key={d.id}>
                  <span className="mut">{fmtDate(d.date)}</span>
                  <span className={d.subjects.length ? '' : 'mut'}>{d.subjects.length ? shorts(d.subjects) : 'subjects open'}</span>
                  <button
                    type="button"
                    className="ghost sm push"
                    onClick={() => onEdit(d)}
                    aria-label={`Edit ${d.name}, ${fmtDate(d.date)}`}
                  >
                    Edit
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <div className="exam-actions">
        <button onClick={() => onEdit(first)}>Edit</button>
      </div>
    </li>
  );
}

/** The LBA as one card: its period, all its subjects, and the days with their subjects folded away. */
/** Where a score sits on the forecast strip, which runs from 20 % to 100 %. */
const lfX = (v: number) => `${Math.max(0, Math.min(1, (v - 20) / 80)) * 100}%`;
const OUTLOOK: Record<LbaEstimate['outlook'], string> = {
  pass: 'likely pass',
  close: 'close call',
  risk: 'at risk',
  early: 'too early to say',
  open: 'no results yet',
};

/** An estimated exam score per LBA subject, one line, the subjects folded away. */
function LbaForecast({ subjects, model }: { subjects: SubjectCode[]; model: Model }) {
  const s = usePlanner();
  const rows = useMemo(() => lbaForecast(s, subjects, model), [s, subjects, model]);
  const gap = useMemo(() => examGap(s), [s]);
  const known = rows.filter((r) => r.est != null);
  if (!known.length) return null;
  const count = (o: LbaEstimate['outlook']) => rows.filter((r) => r.outlook === o).length;
  return (
    <details className="pt-pace lba-fc">
      <summary>
        Score forecast:{' '}
        {(['pass', 'close', 'risk', 'early'] as const)
          .filter((o) => count(o))
          .map((o, i) => (
            <span key={o}>
              {i > 0 && ' · '}
              <span className={`chip-s fc-${o}`}>
                {count(o)} {OUTLOOK[o]}
              </span>
            </span>
          ))}
        {count('open') > 0 && <span className="sm mut"> · {count('open')} without results</span>}
      </summary>
      <p className="sm mut">
        An estimate from your recent ATPLQ scores, how much of the bank you have seen and your last two mocks. Questions you have not seen
        count lower than those you have seen, and mocks count most.{' '}
        {gap && Math.abs(gap.by) >= 1
          ? `Your past exams went ${gap.by < 0 ? 'less well' : 'better'} than the practice before them (${gap.scores} scores): it counts ${Math.round(Math.abs(gap.by))} points ${gap.by < 0 ? 'lower' : 'higher'}. `
          : ''}{' '}
        Grey: your scores pass, but too few questions are seen to tell. The bar shows the likely range; the line is the pass mark,{' '}
        {PASS_MARK} %.
      </p>
      <ul className="cf-list">
        {known.map((r) => (
          <li key={r.code} className={`lf-row fc-${r.outlook}`}>
            <b data-sg={subjectGroup(r.code)} title={SUBJECT[r.code].name}>
              {SUBJECT[r.code].short}
            </b>
            {r.est != null && (
              <>
                <span className="lf-bar" aria-hidden="true" title={`${r.low}–${r.high} %`}>
                  <i className="lf-range" style={{ left: lfX(r.low), right: `calc(100% - ${lfX(r.high)})` }} />
                  <i className="lf-pass" style={{ left: lfX(PASS_MARK) }} />
                  <i className="lf-dot" style={{ left: lfX(r.est) }} />
                </span>
                <span className="lf-est">
                  <b>about {r.est} %</b>{' '}
                  <span className="mut nw">
                    ({r.low}–{r.high})
                  </span>
                </span>
                {r.gain && (
                  <span className="lf-gain sm mut">
                    Most to gain: {r.gain.topic} {r.gain.title} (+{r.gain.points})
                  </span>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

function LbaCard({
  p,
  name,
  models,
  onEdit,
}: {
  p: LbaPeriod;
  name: string;
  models: { atplq: Model; freetas: Model };
  onEdit: () => void;
}) {
  const s = usePlanner();
  const entries = p.days;
  // a later sitting whose subjects are not set asks what is still open
  const open = [...new Set(entries.flatMap((e) => examSubjects(s, e).subjects))];
  const all = [...new Set(entries.flatMap((e) => e.subjects))].sort();
  // one entry per day once the days are set; one entry over the period while they are not
  const known = Object.keys(p.perDay).length ? entries.map((e) => e.date) : [];
  const whole: Exam = { id: 'lba', kind: 'lba', name: 'LBA', date: p.from, endDate: p.to, subjects: all, prepDays: 0 };
  return (
    <li className="card exam-item kind-lba">
      <DateBlock d={p.from} kind="lba" />
      <div className="exam-main">
        <div className="exam-title">
          <h3>{name}</h3>
          <span className="sm mut">
            {range(p.from, p.to)} · <Countdown days={daysBetween(today(), p.from)} />
            {known.length ? ` · ${known.length} exam day${known.length === 1 ? '' : 's'}` : ''}
          </span>
        </div>
        {all.length ? (
          <>
            <Standing exam={whole} models={models} />
            <LbaForecast subjects={all} model={models.atplq} />
          </>
        ) : (
          <p className="exam-unknown">
            <Icon name="info" />
            <span>
              <b>Which subject on which day is not set.</b> The plan gets{' '}
              {open.length === SUBJECTS.length ? 'every subject' : shorts(open) || 'nothing'} ready for the first day.{' '}
              <button type="button" className="link" onClick={onEdit}>
                Set the days
              </button>
            </span>
          </p>
        )}
        {known.length > 0 && (
          <details className="lba-days">
            <summary>Days and subjects ({known.length})</summary>
            <ul>
              {known.map((d) => (
                <li key={d}>
                  <span className="mut">{fmtDate(d)}</span>
                  <span className={p.perDay[d]?.length ? '' : 'mut'}>{p.perDay[d]?.length ? shorts(p.perDay[d]) : 'subjects open'}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <div className="exam-actions">
        <button onClick={onEdit}>Edit</button>
      </div>
    </li>
  );
}

/** One LBA sitting edited as a period; which subjects on which day is a sub-option. Without `p` it is a new one. */
function LbaForm({ p, onDone }: { p?: LbaPeriod; onDone: () => void }) {
  const s = usePlanner();
  const setLba = useStore((x) => x.setLba);
  const others = s.exams.filter((e) => e.kind === 'lba' && !p?.days.some((d) => d.id === e.id));
  const last = others.reduce((m, e) => (e.endDate > m ? e.endDate : m), '');
  const start = p?.from ?? (last ? addDays(last > today() ? last : today(), 42) : addDays(today(), 120));
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(p?.to ?? addDays(start, 3));
  const [perDay, setPerDay] = useState<Record<string, SubjectCode[]>>(p?.perDay ?? {});
  const [byDay, setByDay] = useState(Object.keys(p?.perDay ?? {}).length > 0);
  const end = to < from ? from : to;
  const days: string[] = [];
  for (let d = from; d <= end && days.length < 21; d = addDays(d, 1)) days.push(d);
  const taken = (d: string) => new Set(days.filter((x) => x !== d).flatMap((x) => perDay[x] ?? []));
  return (
    <form
      className="card exam-form"
      onSubmit={(ev) => {
        ev.preventDefault();
        const days = lbaEntries(from, end, byDay ? perDay : null, (i) => uid(`lba${i}`));
        // scores entered before stay with the sitting
        setLba([...others, ...(p ? withScores(days, blockScores(p.days)) : days)]);
        onDone();
      }}
    >
      <h2>{p ? 'Edit the LBA' : others.length ? 'Another LBA sitting' : 'Add the LBA'}</h2>
      <p className="sm mut" style={{ maxWidth: '75ch' }}>
        {others.length
          ? 'More exam days on another date, or a resit. Until then the plan works on what is still open.'
          : 'The first and last day of your LBA exams. The weeks before hold mock exams and the last-100 sets.'}
      </p>
      <div className="grid">
        <label className="f">
          First day
          <DateInput value={from} onChange={setFrom} />
        </label>
        <label className="f">
          Last day
          <DateInput value={to} min={from} onChange={setTo} />
        </label>
      </div>
      <div className="field" style={{ marginTop: 14 }}>
        <span className="lbl">Subjects per day</span>
        <div className="seg" role="group" aria-label="Subjects per day">
          <button type="button" aria-pressed={!byDay} onClick={() => setByDay(false)}>
            Not known yet
          </button>
          <button type="button" aria-pressed={byDay} onClick={() => setByDay(true)}>
            Set per day
          </button>
        </div>
        {byDay ? (
          <ul className="lba-pick">
            {days.map((d) => (
              <li key={d}>
                <b>{fmtDate(d)}</b>
                <div className="chips" role="group" aria-label={`Subjects on ${fmtDate(d)}`}>
                  {SUBJECTS.filter((x) => !taken(d).has(x.code)).map((x) => (
                    <label key={x.code} className="chip">
                      <input
                        type="checkbox"
                        style={{ minHeight: 0 }}
                        checked={(perDay[d] ?? []).includes(x.code)}
                        onChange={(e) =>
                          setPerDay((m) => ({
                            ...m,
                            [d]: e.target.checked ? [...(m[d] ?? []), x.code] : (m[d] ?? []).filter((c) => c !== x.code),
                          }))
                        }
                      />
                      {x.short}
                    </label>
                  ))}
                </div>
              </li>
            ))}
            <li className="sm mut">
              A weekday left empty stays an exam day whose subjects the plan guesses; a weekend day counts only with subjects. Subjects
              already on another day are not offered again.
            </li>
          </ul>
        ) : (
          <p className="sm mut">
            {others.length
              ? 'The plan takes the subjects no other sitting asks, and those you did not pass.'
              : 'The plan gets every subject ready for the first day. Set the days once the authority has sent them.'}
          </p>
        )}
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="pri" type="submit">
          Save
        </button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
        {p && (
          <button
            type="button"
            className="danger ghost push"
            onClick={() => {
              setLba(others);
              offerUndo('LBA exams removed.', () => p.days.forEach(useStore.getState().upsertExam));
              onDone();
            }}
          >
            Remove
          </button>
        )}
      </div>
    </form>
  );
}

export default function Exams() {
  const exams = useStore((s) => s.exams);
  const planner = usePlanner();
  const models = useMemo(() => ({ atplq: buildModel(planner, null, 'atplq'), freetas: buildModel(planner, null, 'freetas') }), [planner]);
  const [edit, setEdit] = useState<Exam | LbaPeriod | 'lba' | null>(null);
  const t = today();
  const pts = ptBlocks(planner).filter((b) => b.to >= t);
  const lba = lbaPeriods(planner);
  const ahead = lba.filter((x) => x.to >= t);
  const unknown = pts.filter(
    (b) => !isCumulativePt(b.name) && b.days.every((d) => !exams.find((x) => x.id === d.id)?.subjects.length),
  ).length;
  return (
    <main>
      <Hero page="/exams">
        <h1>Exams</h1>
        <p className="lede">Subjects with a close exam move up in the plan. Subjects not known yet? Leave them open.</p>
      </Hero>
      {edit === 'lba' ? (
        <LbaForm onDone={() => setEdit(null)} />
      ) : edit && 'perDay' in edit ? (
        <LbaForm key={edit.from} p={edit} onDone={() => setEdit(null)} />
      ) : edit ? (
        <ExamForm key={edit.id} initial={edit} onDone={() => setEdit(null)} />
      ) : (
        <div className="row">
          <button className="pri" onClick={() => setEdit(blank('pt'))}>
            <Icon name="plus" /> Progress test
          </button>
          <button onClick={() => setEdit('lba')}>
            <Icon name="plus" /> {lba.length ? 'LBA sitting' : 'Add the LBA'}
          </button>
        </div>
      )}

      <section aria-labelledby="pt-h">
        <div className="shd">
          <h2 id="pt-h">Progress tests</h2>
          {unknown > 0 && <span className="sm mut">{unknown} without subjects yet</span>}
        </div>
        {pts.length ? (
          <ul className="exam-list">
            {pts.map((b) => (
              <PtCard key={b.from} b={b} models={models} onEdit={(e) => setEdit(exams.find((x) => x.id === e.id) ?? e)} />
            ))}
          </ul>
        ) : (
          <p className="card mut">No progress tests ahead.</p>
        )}
      </section>

      <section aria-labelledby="lba-h">
        <div className="shd">
          <h2 id="lba-h">LBA</h2>
        </div>
        {ahead.length ? (
          <ul className="exam-list">
            {ahead.map((p) => (
              <LbaCard
                key={p.from}
                p={p}
                name={lba.length > 1 ? `LBA ${lba.indexOf(p) + 1}` : 'LBA exams'}
                models={models}
                onEdit={() => setEdit(p)}
              />
            ))}
          </ul>
        ) : (
          <p className="card mut">
            {lba.length ? 'The LBA is behind you.' : 'No LBA dates yet.'}{' '}
            <button type="button" className="link" onClick={() => setEdit('lba')}>
              {lba.length ? 'Add a resit' : 'Add the first and last day'}
            </button>
          </p>
        )}
      </section>

      <PastExams />
    </main>
  );
}

/** A past exam: a progress test over its days, or the LBA over its period. */
interface Past {
  key: string;
  name: string;
  from: string;
  to: string;
  days: Exam[];
  subjects: SubjectCode[];
}

/** Your result per subject, entered after the exam: each against the 75 % pass mark. */
function ScoreForm({ past, onDone }: { past: Past; onDone: () => void }) {
  const upsert = useStore((x) => x.upsertExam);
  const now = blockScores(past.days);
  const [v, setV] = useState<Record<string, string>>(
    Object.fromEntries(past.subjects.map((c) => [c, now[c] == null ? '' : String(now[c])])),
  );
  return (
    <form
      className="score-form"
      onSubmit={(ev) => {
        ev.preventDefault();
        const scores = Object.fromEntries(
          Object.entries(v)
            .filter(([, x]) => x.trim() !== '')
            .map(([c, x]) => [c, Number(x)]),
        ) as Partial<Record<SubjectCode, number>>;
        for (const d of withScores(past.days, scores)) upsert(d);
        onDone();
      }}
    >
      <div className="score-grid">
        {past.subjects.map((c) => (
          <label key={c} className="f">
            <span>
              <b>{SUBJECT[c].short}</b> <span className="mut sm">{SUBJECT[c].name}</span>
            </span>
            <span className="pct-input">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                placeholder="–"
                value={v[c] ?? ''}
                onChange={(e) => setV((m) => ({ ...m, [c]: e.target.value }))}
                aria-label={`${SUBJECT[c].name} score in per cent`}
              />
              %
            </span>
          </label>
        ))}
      </div>
      <div className="row">
        <button className="pri" type="submit">
          Save scores
        </button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** The exams behind you, each as one entry with your scores. */
function PastExams() {
  const s = usePlanner();
  const remove = useStore((x) => x.removeExam);
  const [open, setOpen] = useState<string | null>(null);
  const t = today();
  const lba = lbaPeriods(s);
  const past: Past[] = [
    ...ptBlocks(s)
      .filter((b) => b.to < t)
      .map((b) => ({
        key: b.from,
        name: b.name,
        from: b.from,
        to: b.to,
        days: b.days.map((d) => s.exams.find((x) => x.id === d.id) ?? d),
        subjects: b.subjects,
      })),
    ...lba.flatMap((x, i) =>
      x.to < t
        ? [
            {
              key: `lba${x.from}`,
              name: lba.length > 1 ? `LBA ${i + 1}` : 'LBA',
              from: x.from,
              to: x.to,
              days: x.days,
              // with several sittings only what this one asked, where that is set
              subjects:
                lba.length > 1 && x.days.every((d) => d.subjects.length)
                  ? [...new Set(x.days.flatMap((d) => d.subjects))]
                  : SUBJECTS.map((y) => y.code),
            },
          ]
        : [],
    ),
  ].sort((a, b) => (a.from < b.from ? 1 : -1));
  if (!past.length) return null;
  const withScoresCount = past.filter((p) => Object.keys(blockScores(p.days)).length).length;
  return (
    <details className="card past-exams">
      <summary>
        Past exams ({past.length}){withScoresCount < past.length && <span className="sm mut"> · add your scores to see how you did</span>}
      </summary>
      <ul>
        {past.map((p) => {
          const sc = blockScores(p.days);
          const codes = p.subjects.filter((c) => sc[c] != null);
          const passed = codes.filter((c) => sc[c]! >= PASS_MARK).length;
          return (
            <li key={p.key}>
              <div className="past-head">
                <span className="mut">{range(p.from, p.to)}</span>
                <b>{p.name}</b>
                {codes.length > 0 && (
                  <span className={`sm ${passed === codes.length ? 'ok' : 'bad'}`}>
                    {passed} of {codes.length} passed
                  </span>
                )}
                <span className="past-actions">
                  <button
                    type="button"
                    className="ghost sm"
                    onClick={() => setOpen(open === p.key ? null : p.key)}
                    aria-expanded={open === p.key}
                  >
                    {codes.length ? 'Edit scores' : 'Add scores'}
                  </button>
                  <button
                    type="button"
                    className="ghost sm"
                    aria-label={`Remove ${p.name}`}
                    onClick={() => {
                      for (const d of p.days) remove(d.id);
                      offerUndo(`${p.name} removed.`, () => p.days.forEach(useStore.getState().upsertExam));
                    }}
                  >
                    Remove
                  </button>
                </span>
              </div>
              {codes.length > 0 ? (
                <span className="chips">
                  {codes.map((c) => (
                    <span
                      key={c}
                      className={`score-chip ${sc[c]! >= PASS_MARK ? 'pass' : 'fail'}`}
                      title={`${SUBJECT[c].name}: ${sc[c]} %`}
                    >
                      <b>{SUBJECT[c].short}</b> {sc[c]} %
                    </span>
                  ))}
                </span>
              ) : (
                <span className="sm mut">{p.subjects.length ? shorts(p.subjects) : 'subjects not set'}</span>
              )}
              {(() => {
                const lifted = codes.filter((c) => examBoost(s, c, t));
                return lifted.length > 0 ? (
                  <span className="sm mut">
                    The plan brings {lifted.map((c) => SUBJECT[c].short).join(', ')} up more often for the next weeks.
                  </span>
                ) : null;
              })()}
              {open === p.key && <ScoreForm past={p} onDone={() => setOpen(null)} />}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
