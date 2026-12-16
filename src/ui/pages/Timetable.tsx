import { useState } from 'react';
import { addDays, fmtDate, today, weekday } from '../../domain/dates';
import { uid } from '../../domain/id';
import { SUBJECT, SUBJECTS } from '../../domain/syllabus';
import type { LessonKind, SubjectCode, TimetableEntry } from '../../domain/types';
import { useStore } from '../../store/useStore';
import Hero from '../components/Hero';
import { LESSON_LABEL } from '../labels';

function EntryForm({ date, onDone }: { date: string; onDone: () => void }) {
  const upsert = useStore((s) => s.upsertEntry);
  const [d, setD] = useState(date);
  const [kind, setKind] = useState<LessonKind>('class');
  const [subject, setSubject] = useState<SubjectCode>('050');
  const [topics, setTopics] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const lesson = kind === 'class' || kind === 'selfStudy';
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        upsert({
          id: uid('t'),
          date: d,
          kind,
          subject: lesson ? subject : undefined,
          topics: lesson ? topics : undefined,
          title: title || undefined,
          source: 'manual',
        });
        onDone();
      }}
    >
      <div className="grid">
        <label className="f">
          Date
          <input type="date" value={d} onChange={(e) => setD(e.target.value)} />
        </label>
        <label className="f">
          Kind
          <select value={kind} onChange={(e) => setKind(e.target.value as LessonKind)}>
            {Object.entries(LESSON_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {lesson && (
          <label className="f">
            Subject
            <select
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value as SubjectCode);
                setTopics([]);
              }}
            >
              {SUBJECTS.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.short} · {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="f">
          Title (optional)
          <input value={title} maxLength={60} placeholder="e.g. Met 13 Climatology" onChange={(e) => setTitle(e.target.value)} />
        </label>
      </div>
      {lesson && (
        <>
          <p className="sm mut" style={{ margin: '12px 0 6px' }}>
            Topics taught in this lesson (they open for unseen questions and get a review the next day)
          </p>
          <div className="chips">
            {SUBJECT[subject].topics.map((t) => (
              <label key={t.id} className="chip">
                <input
                  type="checkbox"
                  style={{ minHeight: 0 }}
                  checked={topics.includes(t.id)}
                  onChange={(e) => setTopics(e.target.checked ? [...topics, t.id] : topics.filter((x) => x !== t.id))}
                />
                {t.code} {t.title}
              </label>
            ))}
          </div>
        </>
      )}
      <div className="row" style={{ marginTop: 12 }}>
        <button className="pri" type="submit">
          Add
        </button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function Timetable() {
  const entries = useStore((s) => s.timetable);
  const remove = useStore((s) => s.removeEntry);
  const lastSync = useStore((s) => s.lastSync.freetas);
  const [adding, setAdding] = useState(false);
  const [start, setStart] = useState(() => addDays(today(), -((weekday(today()) + 6) % 7)));
  const days = Array.from({ length: 14 }, (_, i) => addDays(start, i));
  const on = (d: string) => entries.filter((e) => e.date === d);
  const label = (e: TimetableEntry) =>
    `${LESSON_LABEL[e.kind]}${e.subject ? ' ' + SUBJECT[e.subject].short : ''}${e.title ? ' · ' + e.title : ''}`;
  return (
    <main>
      <Hero>
        <h1>Timetable</h1>
        <p className="lede">
          Lessons decide which topics are open for unseen questions and when the after-lesson review comes.{' '}
          {lastSync
            ? `Last read from FreeTAS: ${fmtDate(lastSync.slice(0, 10))}.`
            : 'The extension fills this from FreeTAS automatically; until then add lessons here.'}
        </p>
      </Hero>
      {adding ? (
        <EntryForm date={today()} onDone={() => setAdding(false)} />
      ) : (
        <div className="row">
          <button className="pri" onClick={() => setAdding(true)}>
            + Add lesson or free day
          </button>
        </div>
      )}
      <section>
        <div className="row">
          <button onClick={() => setStart(addDays(start, -14))} aria-label="Previous two weeks">
            ‹
          </button>
          <b>
            {fmtDate(start)} – {fmtDate(addDays(start, 13))}
          </b>
          <button onClick={() => setStart(addDays(start, 14))} aria-label="Next two weeks">
            ›
          </button>
        </div>
        <div className="card">
          <table>
            <tbody>
              {days.map((d) => (
                <tr key={d} className={d === today() ? '' : 'mut-row'}>
                  <td style={{ width: '9em', whiteSpace: 'nowrap' }}>
                    <b>{fmtDate(d)}</b>
                  </td>
                  <td>
                    {on(d).length ? (
                      <div className="chips">
                        {on(d).map((e) => (
                          <span key={e.id} className="chip">
                            {label(e)}
                            {e.topics?.length ? <span className="mut"> ({e.topics.join(', ')})</span> : null}
                            <button aria-label={`Remove ${label(e)}`} onClick={() => remove(e.id)}>
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="sm mut">{[0, 6].includes(weekday(d)) ? 'weekend' : '–'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
