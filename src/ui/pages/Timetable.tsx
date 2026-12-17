import { useState } from 'react';
import { addDays, fmtDate, today, weekday } from '../../domain/dates';
import { uid } from '../../domain/id';
import { SUBJECT, SUBJECTS } from '../../domain/syllabus';
import type { LessonKind, SubjectCode, TimetableEntry } from '../../domain/types';
import { estimatedTopics } from '../../engine/phases';
import { normaliseUrl, fetchCalendar } from '../../import/calendarFetch';
import { parseICS } from '../../import/ical';
import { pdfLines, rowsFromPdfLines } from '../../import/pdfTimetable';
import { rowsFromEvents, type ImportRow, type ImportSource } from '../../import/timetableImport';
import { useStore } from '../../store/useStore';
import { refreshCalendar } from '../calendar';
import Hero from '../components/Hero';
import Icon from '../components/Icon';
import ImportReview from '../components/ImportReview';
import { usePlanner } from '../hooks';
import { LESSON_LABEL } from '../labels';

const lessonKind = (k: LessonKind) => k === 'class' || k === 'selfStudy';

function EntryForm({ initial, onDone }: { initial: TimetableEntry; onDone: () => void }) {
  const upsert = useStore((s) => s.upsertEntry);
  const [e, setE] = useState(initial);
  const set = (p: Partial<TimetableEntry>) => setE((x) => ({ ...x, ...p }));
  const lesson = lessonKind(e.kind);
  const subject = e.subject ?? '050';
  return (
    <form
      className="card"
      onSubmit={(ev) => {
        ev.preventDefault();
        upsert({
          ...e,
          subject: lesson ? subject : undefined,
          topics: lesson ? (e.topics ?? []) : undefined,
          title: e.title || undefined,
          start: e.start || undefined,
          end: e.end || undefined,
        });
        onDone();
      }}
    >
      <h2>{initial.title || initial.subject ? 'Edit entry' : 'New entry'}</h2>
      <div className="grid" style={{ marginTop: 12 }}>
        <label className="f">
          Date
          <input type="date" required value={e.date} onChange={(x) => set({ date: x.target.value })} />
        </label>
        <label className="f">
          Type
          <select value={e.kind} onChange={(x) => set({ kind: x.target.value as LessonKind })}>
            {Object.entries(LESSON_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="f">
          From
          <input type="time" value={e.start ?? ''} onChange={(x) => set({ start: x.target.value })} />
        </label>
        <label className="f">
          To
          <input type="time" value={e.end ?? ''} onChange={(x) => set({ end: x.target.value })} />
        </label>
        {lesson && (
          <label className="f">
            Subject
            <select value={subject} onChange={(x) => set({ subject: x.target.value as SubjectCode, topics: [] })}>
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
          <input value={e.title ?? ''} maxLength={80} placeholder="e.g. MET 13" onChange={(x) => set({ title: x.target.value })} />
        </label>
      </div>
      {lesson && (
        <>
          <p className="sm mut" style={{ margin: '14px 0 6px' }}>
            Topics of this lesson. They open for questions that evening, get a preview the day before and a review the day after. Leave
            empty to let the planner estimate them from the lesson order.
          </p>
          <div className="chips">
            {SUBJECT[subject].topics.map((t) => (
              <label key={t.id} className="chip">
                <input
                  type="checkbox"
                  checked={(e.topics ?? []).includes(t.id)}
                  onChange={(x) =>
                    set({ topics: x.target.checked ? [...(e.topics ?? []), t.id] : (e.topics ?? []).filter((y) => y !== t.id) })
                  }
                />
                {t.id} {t.title}
              </label>
            ))}
          </div>
        </>
      )}
      <div className="row" style={{ marginTop: 14 }}>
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

type Way = 'link' | 'ics' | 'pdf';

function ImportCard({ onRows }: { onRows: (rows: ImportRow[], source: ImportSource, url?: string) => void }) {
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.updateSettings);
  const [way, setWay] = useState<Way>('link');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'That did not work.' });
    }
    setBusy(false);
  };

  if (settings.calendarUrl)
    return (
      <section className="card">
        <h2>Linked to your school calendar</h2>
        <p className="sm mut">
          The timetable updates by itself when you open the planner
          {settings.calendarSyncedAt ? `; last update ${new Date(settings.calendarSyncedAt).toLocaleString('en-GB')}` : ''}. Your
          corrections are kept.
        </p>
        <div className="row" style={{ marginTop: 12 }}>
          <button
            className="pri"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const r = await refreshCalendar();
                setMsg({ ok: true, text: `Updated: ${r.added} entries${r.newExams ? `, ${r.newExams} new progress tests` : ''}.` });
              })
            }
          >
            <Icon name="refresh" />
            Update now
          </button>
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                const text = await fetchCalendar(settings.calendarUrl!);
                onRows(rowsFromEvents(parseICS(text), settings.lessonMap), 'ical');
              })
            }
          >
            Check all entries
          </button>
          <button className="danger" onClick={() => update({ calendarUrl: undefined, calendarSyncedAt: undefined })}>
            Remove link
          </button>
        </div>
        {msg && (
          <p className={`callout ${msg.ok ? 'ok' : 'bad'}`} style={{ marginTop: 12 }}>
            {msg.text}
          </p>
        )}
      </section>
    );

  return (
    <section className="card">
      <h2>Import your timetable</h2>
      <p className="sm mut">
        Best: the calendar link from FreeTAS. It keeps the timetable up to date by itself. A calendar file or a PDF works too.
      </p>
      <div className="seg" role="group" aria-label="Import from" style={{ marginTop: 12 }}>
        {(
          [
            ['link', 'Calendar link'],
            ['ics', 'Calendar file (.ics)'],
            ['pdf', 'PDF'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} aria-pressed={way === k} onClick={() => setWay(k)}>
            {l}
          </button>
        ))}
      </div>
      <div style={{ marginTop: 14 }}>
        {way === 'link' && (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                const text = await fetchCalendar(url);
                onRows(rowsFromEvents(parseICS(text), settings.lessonMap), 'ical', normaliseUrl(url));
              });
            }}
          >
            <label className="f" style={{ flex: '1 1 320px' }}>
              Calendar link (starts with https:// or webcal://)
              <input
                type="url"
                inputMode="url"
                required
                value={url}
                placeholder="webcal://…"
                onChange={(e) => setUrl(e.target.value)}
                autoComplete="off"
              />
            </label>
            <button className="pri" type="submit" disabled={busy} style={{ alignSelf: 'end' }}>
              <Icon name="link" />
              {busy ? 'Loading…' : 'Load'}
            </button>
            <p className="sm mut" style={{ flexBasis: '100%' }}>
              In FreeTAS, find the option to subscribe to or export your calendar and copy the link. Treat it like a password: anyone with
              the link can see your timetable.
            </p>
          </form>
        )}
        {way === 'ics' && (
          <label className="f">
            Calendar file
            <input
              type="file"
              accept=".ics,text/calendar"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f)
                  run(async () => {
                    const text = await f.text();
                    if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('This file is not a calendar (.ics).');
                    onRows(rowsFromEvents(parseICS(text), settings.lessonMap), 'ical');
                  });
              }}
            />
          </label>
        )}
        {way === 'pdf' && (
          <label className="f">
            Timetable as PDF
            <input
              type="file"
              accept="application/pdf,.pdf"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f)
                  run(async () => {
                    const lines = await pdfLines(f);
                    onRows(rowsFromPdfLines(lines, new Date().getFullYear(), settings.lessonMap), 'pdf');
                  });
              }}
            />
            <span className="sm mut">The PDF is read in your browser; it is not uploaded anywhere.</span>
          </label>
        )}
        {busy && way !== 'link' && <p className="sm mut">Reading…</p>}
        {msg && (
          <p className={`callout ${msg.ok ? 'ok' : 'bad'}`} style={{ marginTop: 12 }}>
            {msg.text}
          </p>
        )}
      </div>
    </section>
  );
}

export default function Timetable() {
  const s = usePlanner();
  const remove = useStore((x) => x.removeEntry);
  const importTimetable = useStore((x) => x.importTimetable);
  const update = useStore((x) => x.updateSettings);
  const [editing, setEditing] = useState<TimetableEntry | null>(null);
  const [review, setReview] = useState<{ rows: ImportRow[]; source: ImportSource; url?: string } | null>(null);
  const [done, setDone] = useState('');
  const [start, setStart] = useState(() => addDays(today(), -((weekday(today()) + 6) % 7)));
  const days = Array.from({ length: 14 }, (_, i) => addDays(start, i));
  const est = estimatedTopics(s);
  const on = (d: string) => s.timetable.filter((e) => e.date === d).sort((a, b) => ((a.start ?? '') < (b.start ?? '') ? -1 : 1));
  const blank = (): TimetableEntry => ({ id: uid('t'), date: today(), kind: 'class', subject: '050', topics: [], source: 'manual' });

  return (
    <main>
      <Hero page="/timetable">
        <h1>Timetable</h1>
        <p className="lede">
          Your lessons shape the plan: new questions on a topic the evening it is taught, a short preview the day before, a review the day
          after, and less to do on long school days.
        </p>
      </Hero>

      {done && (
        <p className="callout ok">
          <Icon name="check" />
          <span>{done}</span>
        </p>
      )}

      {review ? (
        <ImportReview
          initial={review.rows}
          onCancel={() => setReview(null)}
          onImport={(rows) => {
            const r = importTimetable(rows, review.source);
            if (review.url) update({ calendarUrl: review.url, calendarSyncedAt: new Date().toISOString() });
            setDone(
              `Imported ${r.added} entries${r.removed ? ` (replacing ${r.removed} from the last import)` : ''}${r.newExams ? `, ${r.newExams} progress tests added under Exams` : ''}.`,
            );
            setReview(null);
          }}
        />
      ) : editing ? (
        <EntryForm initial={editing} onDone={() => setEditing(null)} />
      ) : (
        <ImportCard
          onRows={(rows, source, url) => {
            setDone('');
            setReview({ rows, source, url });
          }}
        />
      )}

      <section className="card">
        <div className="shd">
          <h2>
            {fmtDate(start, { day: 'numeric', month: 'short' })} –{' '}
            {fmtDate(addDays(start, 13), { day: 'numeric', month: 'short', year: 'numeric' })}
          </h2>
          <div className="row">
            <button onClick={() => setStart(addDays(start, -14))} aria-label="Previous two weeks">
              ‹
            </button>
            <button onClick={() => setStart(addDays(today(), -((weekday(today()) + 6) % 7)))}>This week</button>
            <button onClick={() => setStart(addDays(start, 14))} aria-label="Next two weeks">
              ›
            </button>
            <button className="pri" onClick={() => setEditing(blank())}>
              + Add entry
            </button>
          </div>
        </div>
        <div style={{ marginTop: 8 }}>
          {days.map((d) => (
            <div key={d} className={`day${d === today() ? ' today' : ''}`}>
              <div className="dlabel">{fmtDate(d)}</div>
              <div className="entries">
                {on(d).length ? (
                  on(d).map((e) => {
                    const topics = e.topics?.length ? e.topics : (est.get(e.id) ?? []);
                    return (
                      <div key={e.id} className="entry">
                        <span className="time">{e.start ? `${e.start}${e.end ? `–${e.end}` : ''}` : LESSON_LABEL[e.kind]}</span>
                        <span>
                          <b>{e.subject ? SUBJECT[e.subject].name : LESSON_LABEL[e.kind]}</b>
                          {e.title ? <span className="mut"> · {e.title}</span> : null}
                          {topics.length > 0 && (
                            <span className="topics">
                              {' '}
                              · {e.topics?.length ? '' : '≈ '}
                              {topics.join(', ')}
                            </span>
                          )}
                        </span>
                        <span className="row" style={{ flexWrap: 'nowrap' }}>
                          <button className="ghost" onClick={() => setEditing(e)} aria-label={`Edit ${e.title ?? 'entry'}`}>
                            Edit
                          </button>
                          <button className="ghost" onClick={() => remove(e.id)} aria-label={`Remove ${e.title ?? 'entry'}`}>
                            ×
                          </button>
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <span className="sm mut">{[0, 6].includes(weekday(d)) ? 'Weekend' : 'Nothing entered'}</span>
                )}
              </div>
            </div>
          ))}
        </div>
        <p className="sm mut" style={{ marginTop: 10 }}>
          ≈ topics are estimated from the order of the lessons. Set them under Edit if you know them.
        </p>
      </section>
    </main>
  );
}
