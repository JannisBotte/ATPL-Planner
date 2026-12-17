import { useMemo, useState } from 'react';
import { addDays, daysBetween, fmtDate, today } from '../../domain/dates';
import { uid } from '../../domain/id';
import { SUBJECT } from '../../domain/syllabus';
import type { Exam, ExamKind, PlannerState } from '../../domain/types';
import { examReadiness, type Readiness } from '../../engine/insights';
import { buildModel, type Model } from '../../engine/model';
import { examSubjects } from '../../engine/phases';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';
import Hero from '../components/Hero';
import Icon from '../components/Icon';
import SubjectPicker from '../components/SubjectPicker';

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

/** What the plan assumes while the subjects of an exam are not known yet. */
function guessLine(s: PlannerState, e: Exam) {
  const { subjects } = examSubjects(s, e);
  if (e.kind === 'lba')
    return `Until you know, the plan gets every subject not set for another LBA day ready for this one (${subjects.length} subjects).`;
  return subjects.length
    ? `Until you know, the plan assumes the subjects taught since the last test: ${shorts(subjects)} (from your timetable).`
    : 'Until you know, the plan cannot tell which subjects: no lessons in the timetable before it.';
}

function ExamForm({ initial, onDone }: { initial: Exam; onDone: () => void }) {
  const upsert = useStore((s) => s.upsertExam);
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
          Type
          <select value={e.kind} onChange={(x) => set({ kind: x.target.value as ExamKind })}>
            <option value="pt">Progress test (school)</option>
            <option value="lba">LBA exam day</option>
          </select>
        </label>
        <label className="f">
          Name
          <input value={e.name} maxLength={30} onChange={(x) => set({ name: x.target.value })} />
        </label>
        <label className="f">
          From
          <input
            type="date"
            value={e.date}
            onChange={(x) => set({ date: x.target.value, endDate: x.target.value > e.endDate ? x.target.value : e.endDate })}
          />
        </label>
        <label className="f">
          To
          <input type="date" value={e.endDate} min={e.date} onChange={(x) => set({ endDate: x.target.value })} />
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
          <p className="sm mut">{guessLine(s, { ...e, subjects: [] })} Set them here once you know.</p>
        )}
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="pri" type="submit">
          Save
        </button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

const LEVEL: Record<Readiness, string> = { ready: 'ready', close: 'nearly', behind: 'behind', open: 'not started' };

/** Per subject of an upcoming exam: how much of its bank you have seen and your recent score. */
function Readiness({ exam, models }: { exam: Exam; models: { atplq: Model; freetas: Model } }) {
  const s = usePlanner();
  const rows = examReadiness(s, exam, models);
  if (!rows.length) return null;
  return (
    <div className="exam-ready">
      <span className="sm mut">{exam.kind === 'pt' ? 'FreeTAS seen · score' : 'ATPLQ seen · score · mocks'}</span>
      <span className="chips">
        {rows.map((r) => (
          <span key={r.code} className={`rchip lv-${r.level}`} title={`${SUBJECT[r.code].name}: ${LEVEL[r.level]}`}>
            <b>{SUBJECT[r.code].short}</b> {Math.round(r.coverage * 100)} % · {r.score == null ? '–' : `${Math.round(r.score)} %`}
            {r.mocks != null && ` · ${Math.round(r.mocks)} %`}
          </span>
        ))}
      </span>
    </div>
  );
}

function ExamCard({ e, models, onEdit }: { e: Exam; models: { atplq: Model; freetas: Model }; onEdit: () => void }) {
  const s = usePlanner();
  const remove = useStore((x) => x.removeExam);
  const t = today();
  const days = daysBetween(t, e.date);
  const known = e.subjects.length > 0;
  return (
    <li className={`card exam-item kind-${e.kind}`}>
      <div className="exam-date" aria-hidden="true">
        <b>{new Date(e.date + 'T12:00:00').getDate()}</b>
        <span>{new Date(e.date + 'T12:00:00').toLocaleDateString('en-GB', { month: 'short' })}</span>
      </div>
      <div className="exam-main">
        <div className="exam-title">
          <h3>{e.name}</h3>
          <span className="tag">{KIND[e.kind]}</span>
          <span className="sm mut">
            {fmtDate(e.date, { weekday: 'short', day: 'numeric', month: 'short' })}
            {e.endDate !== e.date ? ` – ${fmtDate(e.endDate, { weekday: 'short', day: 'numeric', month: 'short' })}` : ''} ·{' '}
            {days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`}
            {e.kind === 'pt' && e.prepDays > 0 ? ` · ${e.prepDays} prep days${e.noSchoolDuringPrep ? ', no school' : ''}` : ''}
          </span>
        </div>
        {known ? (
          <p className="exam-subjects">
            {e.subjects.map((c) => (
              <span key={c} className="subj" title={SUBJECT[c].name}>
                {SUBJECT[c].short}
              </span>
            ))}
          </p>
        ) : (
          <p className="exam-unknown">
            <Icon name="info" />
            <span>
              <b>Subjects not known yet.</b> {guessLine(s, e)}{' '}
              <button type="button" className="link" onClick={onEdit}>
                Set subjects
              </button>
            </span>
          </p>
        )}
        {known && <Readiness exam={e} models={models} />}
      </div>
      <div className="exam-actions">
        <button onClick={onEdit}>Edit</button>
        <button
          className="danger ghost"
          aria-label={`Remove ${e.name}`}
          onClick={() => window.confirm(`Remove ${e.name}?`) && remove(e.id)}
        >
          Remove
        </button>
      </div>
    </li>
  );
}

export default function Exams() {
  const exams = useStore((s) => s.exams);
  const planner = usePlanner();
  const models = useMemo(() => ({ atplq: buildModel(planner, null, 'atplq'), freetas: buildModel(planner, null, 'freetas') }), [planner]);
  const remove = useStore((s) => s.removeExam);
  const [edit, setEdit] = useState<Exam | null>(null);
  const t = today();
  const sorted = [...exams].sort((a, b) => (a.date < b.date ? -1 : 1));
  const coming = sorted.filter((e) => e.endDate >= t);
  const past = sorted.filter((e) => e.endDate < t).reverse();
  const unknown = coming.filter((e) => !e.subjects.length).length;
  return (
    <main>
      <Hero page="/exams">
        <h1>Exams</h1>
        <p className="lede">
          Progress tests and LBA exam days drive the plan: subjects with a close exam move up, PT prep puts FreeTAS first, and the weeks
          before the LBA hold mock exams. Don’t know the subjects of a day yet? Leave them open: the plan makes a sensible guess.
        </p>
      </Hero>
      {edit ? (
        <ExamForm key={edit.id} initial={edit} onDone={() => setEdit(null)} />
      ) : (
        <div className="row">
          <button className="pri" onClick={() => setEdit(blank('pt'))}>
            <Icon name="plus" /> Progress test
          </button>
          <button onClick={() => setEdit(blank('lba'))}>
            <Icon name="plus" /> LBA exam day
          </button>
        </div>
      )}

      <section aria-labelledby="coming-h">
        <div className="shd">
          <h2 id="coming-h">Coming up</h2>
          {unknown > 0 && <span className="sm mut">{unknown} without subjects yet</span>}
        </div>
        {coming.length ? (
          <ul className="exam-list">
            {coming.map((e) => (
              <ExamCard key={e.id} e={e} models={models} onEdit={() => setEdit(e)} />
            ))}
          </ul>
        ) : (
          <p className="card mut">No exams ahead. Add your LBA exam days (one entry per day) and your progress tests.</p>
        )}
      </section>

      {past.length > 0 && (
        <details className="card past-exams">
          <summary>Past exams ({past.length})</summary>
          <ul>
            {past.map((e) => (
              <li key={e.id}>
                <span className="mut">{fmtDate(e.date)}</span> <b>{e.name}</b>{' '}
                <span className="sm mut">{e.subjects.length ? shorts(e.subjects) : 'subjects not set'}</span>
                <button className="ghost sm" onClick={() => window.confirm(`Remove ${e.name}?`) && remove(e.id)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </main>
  );
}
