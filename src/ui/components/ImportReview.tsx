import { useMemo, useState } from 'react';
import { fmtDate } from '../../domain/dates';
import { SUBJECT, SUBJECTS } from '../../domain/syllabus';
import type { LessonKind, SubjectCode } from '../../domain/types';
import type { ImportRow } from '../../import/timetableImport';
import { LESSON_LABEL } from '../labels';

type KindValue = LessonKind | 'exam';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

function TopicPicker({ row, onChange }: { row: ImportRow; onChange: (topics: string[]) => void }) {
  const [open, setOpen] = useState(false);
  if (!row.subject) return <span className="mut">–</span>;
  return (
    <div>
      <button className="link" onClick={() => setOpen(!open)} aria-expanded={open}>
        {row.topics.length ? row.topics.join(', ') : 'add topics'}
      </button>
      {!row.topics.length && <div className="sm mut">estimated from lesson order</div>}
      {open && (
        <div className="topic-pick">
          {SUBJECT[row.subject].topics.map((t) => (
            <label key={t.id}>
              <input
                type="checkbox"
                checked={row.topics.includes(t.id)}
                onChange={(e) => onChange(e.target.checked ? [...row.topics, t.id] : row.topics.filter((x) => x !== t.id))}
              />
              {t.id} {t.title}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** The rows found in a calendar or PDF, to check and correct before they are imported. */
export default function ImportReview({
  initial,
  onImport,
  onCancel,
}: {
  initial: ImportRow[];
  onImport: (rows: ImportRow[]) => void;
  onCancel: () => void;
}) {
  const [rows, setRows] = useState(initial);
  const [only, setOnly] = useState<'all' | 'lessons' | 'check'>('all');
  const set = (key: string, patch: Partial<ImportRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const inc = rows.filter((r) => r.include);
  const count = {
    lessons: inc.filter((r) => !r.exam && (r.kind === 'class' || r.kind === 'selfStudy')).length,
    free: inc.filter((r) => r.kind === 'free' || r.kind === 'holiday').length,
    exams: inc.filter((r) => r.exam).length,
    noSubject: rows.filter((r) => r.kind === 'class' && !r.subject).length,
  };
  const shown = useMemo(
    () =>
      rows.filter((r) =>
        only === 'lessons'
          ? r.kind === 'class' || r.kind === 'selfStudy'
          : only === 'check'
            ? !r.include || (r.kind === 'class' && !r.subject) || r.exam
            : true,
      ),
    [rows, only],
  );
  if (!rows.length)
    return (
      <div className="callout warn">
        <span>
          Nothing found that looks like a lesson. If this is your timetable, send a copy to whoever maintains the planner, so the reader can
          learn its layout.
        </span>
        <button onClick={onCancel}>Close</button>
      </div>
    );
  return (
    <section className="card">
      <h2>Check before importing</h2>
      <p className="sm mut">
        Found <b>{plural(count.lessons, 'lesson')}</b>, <b>{plural(count.free, 'free day')}</b> and <b>{plural(count.exams, 'exam')}</b>{' '}
        between {fmtDate(rows[0].date)} and {fmtDate(rows[rows.length - 1].date)}. Fix anything that is wrong: the planner remembers your
        corrections for the next update.
        {count.noSubject > 0 && <span className="need"> {count.noSubject} entries without a subject are left out until you pick one.</span>}
      </p>
      <div className="row">
        <div className="seg" role="group" aria-label="Show">
          {(
            [
              ['all', 'All'],
              ['lessons', 'Lessons'],
              ['check', 'To check'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} aria-pressed={only === k} onClick={() => setOnly(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="imp">
        <table>
          <thead>
            <tr>
              <th aria-label="Import" />
              <th>Date</th>
              <th>Entry</th>
              <th>Type</th>
              <th>Subject</th>
              <th>Topics</th>
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, 400).map((r) => (
              <tr key={r.key} className={r.include ? '' : 'off'}>
                <td>
                  <input
                    type="checkbox"
                    aria-label="Import this entry"
                    checked={r.include}
                    onChange={(e) => set(r.key, { include: e.target.checked })}
                  />
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {fmtDate(r.date)}
                  {r.start && (
                    <div className="sm mut">
                      {r.start}
                      {r.end ? `–${r.end}` : ''}
                    </div>
                  )}
                </td>
                <td>
                  {r.title}
                  {r.corrected && <div className="sm mut">your correction</div>}
                </td>
                <td>
                  <select
                    aria-label="Type"
                    value={r.exam ? 'exam' : r.kind}
                    onChange={(e) => {
                      const v = e.target.value as KindValue;
                      set(r.key, v === 'exam' ? { exam: true, kind: 'other', include: true } : { exam: false, kind: v, include: true });
                    }}
                  >
                    {(Object.keys(LESSON_LABEL) as LessonKind[]).map((k) => (
                      <option key={k} value={k}>
                        {LESSON_LABEL[k]}
                      </option>
                    ))}
                    <option value="exam">Progress test</option>
                  </select>
                </td>
                <td>
                  {r.kind === 'class' || r.kind === 'selfStudy' || r.exam ? (
                    <select
                      aria-label="Subject"
                      value={r.subject ?? ''}
                      className={r.kind === 'class' && !r.subject ? 'need' : ''}
                      onChange={(e) =>
                        set(r.key, {
                          subject: (e.target.value || undefined) as SubjectCode | undefined,
                          topics: [],
                          include: !!e.target.value || r.exam,
                        })
                      }
                    >
                      <option value="">Pick…</option>
                      {SUBJECTS.map((x) => (
                        <option key={x.code} value={x.code}>
                          {x.short} · {x.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="mut">–</span>
                  )}
                </td>
                <td>
                  {r.kind === 'class' || r.kind === 'selfStudy' ? (
                    <TopicPicker row={r} onChange={(topics) => set(r.key, { topics })} />
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length > 400 && <p className="sm mut">Showing the first 400 of {shown.length} entries; all of them are imported.</p>}
      </div>
      <div className="row">
        <button className="pri big" onClick={() => onImport(rows)} disabled={!inc.length}>
          Import {inc.length} entries
        </button>
        <button onClick={onCancel}>Cancel</button>
      </div>
    </section>
  );
}
