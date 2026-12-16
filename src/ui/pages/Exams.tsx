import { useState } from 'react';
import { addDays, fmtDate, today } from '../../domain/dates';
import { uid } from '../../domain/id';
import { SUBJECT } from '../../domain/syllabus';
import type { Exam, ExamKind } from '../../domain/types';
import { useStore } from '../../store/useStore';
import Hero from '../components/Hero';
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

function ExamForm({ initial, onDone }: { initial: Exam; onDone: () => void }) {
  const upsert = useStore((s) => s.upsertExam);
  const [e, setE] = useState(initial);
  const set = (p: Partial<Exam>) => setE((x) => ({ ...x, ...p }));
  return (
    <form
      className="card"
      onSubmit={(ev) => {
        ev.preventDefault();
        upsert({ ...e, endDate: e.endDate < e.date ? e.date : e.endDate });
        onDone();
      }}
    >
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
              <input type="number" min={0} max={42} value={e.prepDays} onChange={(x) => set({ prepDays: +x.target.value })} />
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
      <p className="sm mut" style={{ margin: '12px 0 6px' }}>
        Subjects in this exam
      </p>
      <SubjectPicker value={e.subjects} onChange={(subjects) => set({ subjects })} />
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

export default function Exams() {
  const exams = useStore((s) => s.exams);
  const remove = useStore((s) => s.removeExam);
  const [edit, setEdit] = useState<Exam | null>(null);
  const sorted = [...exams].sort((a, b) => (a.date < b.date ? -1 : 1));
  return (
    <main>
      <Hero>
        <h1>Exams</h1>
        <p className="lede">
          Progress tests and LBA exam days drive the plan: subjects with a close exam move up, PT prep puts FreeTAS first, and the weeks
          before the LBA hold mock exams.
        </p>
      </Hero>
      {edit ? (
        <ExamForm initial={edit} onDone={() => setEdit(null)} />
      ) : (
        <div className="row">
          <button className="pri" onClick={() => setEdit(blank('pt'))}>
            + Progress test
          </button>
          <button onClick={() => setEdit(blank('lba'))}>+ LBA exam day</button>
        </div>
      )}
      <section className="card" style={{ overflowX: 'auto' }}>
        {sorted.length ? (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Exam</th>
                <th>Subjects</th>
                <th>Prep</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sorted.map((e) => (
                <tr key={e.id} className={e.endDate < today() ? 'mut' : ''}>
                  <td>
                    {fmtDate(e.date)}
                    {e.endDate !== e.date ? ` – ${fmtDate(e.endDate)}` : ''}
                  </td>
                  <td>
                    <b>{e.name}</b> <span className="sm mut">{e.kind === 'pt' ? 'progress test' : 'LBA'}</span>
                  </td>
                  <td>{e.subjects.map((c) => SUBJECT[c].short).join(', ') || <span className="bad">no subjects</span>}</td>
                  <td>{e.kind === 'pt' ? `${e.prepDays} days${e.noSchoolDuringPrep ? ', no school' : ''}` : '–'}</td>
                  <td className="r">
                    <button onClick={() => setEdit(e)}>Edit</button>{' '}
                    <button className="danger" onClick={() => remove(e.id)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mut">No exams yet. Add your LBA exam days (one entry per day, with its subjects) and your progress tests.</p>
        )}
      </section>
    </main>
  );
}
