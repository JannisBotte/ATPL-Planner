import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { addDays, fmtDate, today, weekday } from '../../domain/dates';
import { uid } from '../../domain/id';
import { SUBJECT, SUBJECTS } from '../../domain/syllabus';
import type { Exam, LessonKind, SubjectCode, TimetableEntry } from '../../domain/types';
import { estimatedTopics } from '../../engine/phases';
import { normaliseUrl, fetchCalendar } from '../../import/calendarFetch';
import { parseICS } from '../../import/ical';
import { pdfLines, rowsFromPdfLines } from '../../import/pdfTimetable';
import { rowsFromEvents, type ImportRow, type ImportSource } from '../../import/timetableImport';
import { useStore } from '../../store/useStore';
import { refreshCalendar } from '../calendar';
import Hero from '../components/Hero';
import { offerUndo } from '../undo';
import Icon from '../components/Icon';
import ImportReview from '../components/ImportReview';
import TopicPicker from '../components/TopicPicker';
import DateInput from '../components/DateInput';
import Unfold from '../components/Unfold';
import { usePlanner } from '../hooks';
import { LESSON_LABEL } from '../labels';
import { usePaging } from '../motion';

const lessonKind = (k: LessonKind) => k === 'class' || k === 'selfStudy';

function EntryForm({ initial, onDone, inline }: { initial: TimetableEntry; onDone: () => void; inline?: boolean }) {
  const upsert = useStore((s) => s.upsertEntry);
  const remove = useStore((s) => s.removeEntry);
  const exists = useStore((s) => s.timetable.some((x) => x.id === initial.id));
  const [e, setE] = useState(initial);
  const set = (p: Partial<TimetableEntry>) => setE((x) => ({ ...x, ...p }));
  const lesson = lessonKind(e.kind);
  const subject = e.subject ?? '050';
  return (
    <form
      className={inline ? 'entry-form' : 'card'}
      onSubmit={(ev) => {
        ev.preventDefault();
        upsert({
          ...e,
          subject: lesson ? subject : undefined,
          topics: lesson ? (e.topics ?? []) : undefined,
          subtopics: lesson && e.subtopics?.length ? e.subtopics : undefined,
          title: e.title || undefined,
          start: e.start || undefined,
          end: e.end || undefined,
        });
        onDone();
      }}
    >
      {!inline && <h2>{exists ? 'Edit entry' : 'New entry'}</h2>}
      <div className="grid entry-grid" style={{ marginTop: 12 }}>
        <label className="f">
          Date
          <DateInput value={e.date} onChange={(d) => set({ date: d })} />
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
            <select value={subject} onChange={(x) => set({ subject: x.target.value as SubjectCode, topics: [], subtopics: [] })}>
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
            Topics of this lesson, or just some subtopics. That evening they get a FreeTAS set first, then an ATPLQ set, and a review the
            days after. Left empty, the lesson gets no question sets: new questions only come on topics you set here or already practise,
            until the subject is Finished or the lessons are over.
          </p>
          <TopicPicker subject={subject} value={{ topics: e.topics ?? [], subtopics: e.subtopics ?? [] }} onChange={(v) => set(v)} />
        </>
      )}
      <div className="row" style={{ marginTop: 14 }}>
        <button className="pri" type="submit">
          Save
        </button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
        {exists && (
          <button
            type="button"
            className="danger"
            style={{ marginLeft: 'auto' }}
            onClick={() => {
              remove(initial.id);
              offerUndo('Entry removed.', () => useStore.getState().restoreEntry(initial));
              onDone();
            }}
          >
            Remove
          </button>
        )}
      </div>
      {exists && initial.source === 'ical' && (
        <p className="sm mut" style={{ marginTop: 8 }}>
          Removed lessons of the school calendar come back with its next update; change the type to “Free day” instead to keep it off.
        </p>
      )}
    </form>
  );
}

const sameName = (e: TimetableEntry) => !!e.subject && !!e.title && e.title.trim().toLowerCase() === SUBJECT[e.subject].name.toLowerCase();
/** The lesson's own title only where it says more than the subject's name. */
const extraTitle = (e: TimetableEntry) =>
  e.subject
    ? sameName(e) || !e.title || SUBJECT[e.subject].name.toLowerCase().startsWith(e.title.trim().toLowerCase())
      ? ''
      : e.title
    : (e.title ?? '');

/** One entry: tap to edit it right there. */
function EntryRow({
  e,
  est,
  editing,
  onEdit,
  onDone,
}: {
  e: TimetableEntry;
  est: string[];
  editing: boolean;
  onEdit: () => void;
  onDone: () => void;
}) {
  const set = e.subtopics?.length ? e.subtopics : (e.topics ?? []);
  const lesson = lessonKind(e.kind);
  const extra = extraTitle(e);
  return (
    <div className={`entry${editing ? ' open' : ''}`}>
      <button type="button" className="entry-main" onClick={editing ? onDone : onEdit} aria-expanded={editing}>
        <span className="unseen">{editing ? 'Close' : 'Edit'}: </span>
        <span className="time">{e.start ? `${e.start}${e.end ? `–${e.end}` : ''}` : 'All day'}</span>
        <span className="what">
          {e.subject ? (
            <>
              <b>{SUBJECT[e.subject].name}</b>
              {e.kind === 'selfStudy' && <span className="mut"> · self-study</span>}
            </>
          ) : (
            <b>{LESSON_LABEL[e.kind]}</b>
          )}
          {extra && <span className="mut"> · {extra}</span>}
          {lesson && (set.length || est.length) ? (
            <span className="entry-topics">
              {set.length
                ? set.map((t) => (
                    <span key={t} className="tchip set">
                      {t}
                    </span>
                  ))
                : est.map((t) => (
                    <span key={t} className="tchip est" title="A guess from the order of the lessons">
                      ≈ {t}
                    </span>
                  ))}
            </span>
          ) : null}
        </span>
        <Icon name="chevron" />
      </button>
      {editing && <EntryForm initial={e} onDone={onDone} inline />}
    </div>
  );
}

type Row =
  | { kind: 'days'; from: string; to: string; entries: TimetableEntry[]; exams: Exam[] }
  | { kind: 'weekend'; from: string; to: string }
  | { kind: 'empty'; from: string; to: string };

/** A progress test or LBA day, as set under Exams: a tap opens it there. */
function ExamRow({ e }: { e: Exam }) {
  return (
    <div className="entry exam">
      <Link className="entry-main" to="/exams">
        <span className="time">All day</span>
        <span className="what">
          <b>{e.name}</b>
          {e.subjects.length > 0 && <span className="mut"> · {e.subjects.map((c) => SUBJECT[c].short).join(', ')}</span>}
        </span>
        <Icon name="chevron" />
      </Link>
    </div>
  );
}

/** Days in order, with runs of the same all-day entry (holidays), empty weekends and empty weekdays each in one line. */
function rowsOf(days: string[], on: (d: string) => TimetableEntry[], examsOn: (d: string) => Exam[]): Row[] {
  const out: Row[] = [];
  const allDay = (es: TimetableEntry[]) =>
    es.length === 1 && !es[0].start && !lessonKind(es[0].kind) ? `${es[0].kind}|${es[0].title ?? ''}` : '';
  for (const d of days) {
    const es = on(d);
    const exams = examsOn(d);
    const last = out[out.length - 1];
    const weekend = [0, 6].includes(weekday(d));
    if (!es.length && !exams.length) {
      const k = weekend ? 'weekend' : 'empty';
      if (last?.kind === k && addDays(last.to, 1) === d) last.to = d;
      else out.push({ kind: k, from: d, to: d });
      continue;
    }
    const key = exams.length ? '' : allDay(es);
    if (key && last?.kind === 'days' && !last.exams.length && allDay(last.entries) === key && addDays(last.to, 1) === d) {
      last.to = d;
      continue;
    }
    out.push({ kind: 'days', from: d, to: d, entries: es, exams });
  }
  return out;
}

const dayRange = (a: string, b: string) =>
  a === b
    ? fmtDate(a)
    : `${fmtDate(a, { weekday: 'short', day: 'numeric' })} – ${fmtDate(b, { weekday: 'short', day: 'numeric', month: 'short' })}`;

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
      <section className="card tt-linked">
        <p className="tt-linked-head">
          <Icon name="link" />
          <span>
            <b>Linked to your school calendar.</b>{' '}
            <span className="mut sm">
              Updates by itself when you open the planner
              {settings.calendarSyncedAt
                ? `; last ${new Date(settings.calendarSyncedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
                : ''}
              . Your corrections are kept.
            </span>
          </span>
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
          <button
            className="ghost sm"
            style={{ marginLeft: 'auto' }}
            onClick={() => update({ calendarUrl: undefined, calendarSyncedAt: undefined })}
          >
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
            ['link', 'Link'],
            ['ics', 'Calendar file'],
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

type Span = 'week' | '2weeks' | 'month' | 'all';
const SPANS: [Span, string][] = [
  ['week', 'Week'],
  ['2weeks', '2 weeks'],
  ['month', 'Month'],
  ['all', 'All'],
];
const SPAN_KEY = 'atplPlanner.timetableSpan';

const mondayOf = (d: string) => addDays(d, -((weekday(d) + 6) % 7));
const addMonths = (first: string, n: number) => {
  const [y, m] = first.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return t.toISOString().slice(0, 10);
};

/** The days shown: a week or two from the Monday of the anchor, its month, or everything from this week on. */
function rangeOf(span: Span, anchor: string, last: string): { from: string; to: string } {
  if (span === 'month') {
    const from = `${anchor.slice(0, 7)}-01`;
    return { from, to: addDays(addMonths(from, 1), -1) };
  }
  if (span === 'all') {
    const from = mondayOf(today());
    return { from, to: addDays(mondayOf(last), 6) };
  }
  const from = mondayOf(anchor);
  return { from, to: addDays(from, span === 'week' ? 6 : 13) };
}

/** Days split at each Monday. */
function weeksOf(days: string[]): string[][] {
  const out: string[][] = [];
  for (const d of days) {
    if (!out.length || weekday(d) === 1) out.push([]);
    out[out.length - 1].push(d);
  }
  return out;
}

function weekName(first: string): string {
  const diff = Math.round((Date.parse(mondayOf(first)) - Date.parse(mondayOf(today()))) / (7 * 864e5));
  if (diff === 0) return 'This week';
  if (diff === 1) return 'Next week';
  if (diff === -1) return 'Last week';
  return `Week of ${fmtDate(mondayOf(first), { day: 'numeric', month: 'short' })}`;
}

export default function Timetable() {
  const s = usePlanner();
  const importTimetable = useStore((x) => x.importTimetable);
  const update = useStore((x) => x.updateSettings);
  const [editing, setEditing] = useState<TimetableEntry | null>(null);
  const [review, setReview] = useState<{ rows: ImportRow[]; source: ImportSource; url?: string } | null>(null);
  const [done, setDone] = useState('');
  const [span, setSpanState] = useState<Span>(() => {
    const v = localStorage.getItem(SPAN_KEY);
    return SPANS.some(([k]) => k === v) ? (v as Span) : '2weeks';
  });
  const [anchor, setAnchor] = useState(today());
  const setSpan = (v: Span) => {
    setSpanState(v);
    localStorage.setItem(SPAN_KEY, v);
  };
  const lastDate = [...s.timetable.map((e) => e.date), ...s.exams.map((e) => e.endDate)].reduce((m, d) => (d > m ? d : m), today());
  const { from, to } = rangeOf(span, anchor, lastDate);
  const days: string[] = [];
  for (let d = from; d <= to && days.length < 800; d = addDays(d, 1)) days.push(d);
  const page = useRef<HTMLElement>(null);
  const step = usePaging(page, `${from}/${span}`, (dir) => {
    if (span === 'all') return false;
    setAnchor(span === 'month' ? addMonths(from, dir) : addDays(anchor, dir * (span === 'week' ? 7 : 14)));
    return true;
  });
  const linked = !!s.settings.calendarUrl;
  // the import waits behind a button once lessons are there
  const [importing, setImporting] = useState(!s.timetable.length);
  const est = estimatedTopics(s);
  const on = (d: string) => s.timetable.filter((e) => e.date === d).sort((a, b) => ((a.start ?? '') < (b.start ?? '') ? -1 : 1));
  const examsOn = (d: string) => s.exams.filter((e) => e.date <= d && d <= e.endDate);
  const filled = (d: string) => on(d).length > 0 || examsOn(d).length > 0;
  const blank = (): TimetableEntry => ({ id: uid('t'), date: today(), kind: 'class', subject: '050', topics: [], source: 'manual' });

  return (
    <main>
      <Hero page="/timetable">
        <h1>Timetable</h1>
        <p className="lede">Questions come the evening after a lesson, and less on long school days.</p>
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
      ) : editing && !s.timetable.some((x) => x.id === editing.id) ? (
        <EntryForm initial={editing} onDone={() => setEditing(null)} />
      ) : (
        <>
          <div className="row">
            <button className="pri" onClick={() => setEditing(blank())}>
              <Icon name="plus" /> Lesson or day off
            </button>
            {s.timetable.length > 0 && (
              <button aria-expanded={importing} onClick={() => setImporting(!importing)}>
                <Icon name={linked ? 'link' : 'upload'} /> {linked ? 'School calendar' : 'Import'}
              </button>
            )}
          </div>
          <Unfold open={importing || !s.timetable.length}>
            {() => (
              <ImportCard
                onRows={(rows, source, url) => {
                  setDone('');
                  setReview({ rows, source, url });
                }}
              />
            )}
          </Unfold>
        </>
      )}

      <section ref={page}>
        <div className="cal-go">
          {span !== 'all' && (
            <button type="button" onClick={() => step(-1)} aria-label="Earlier" title="Earlier (←)">
              ‹
            </button>
          )}
          <b className="cal-when">
            {span === 'month'
              ? fmtDate(from, { month: 'long', year: 'numeric' })
              : span === 'all'
                ? 'From this week on'
                : `${fmtDate(from, { day: 'numeric', month: 'short' })} – ${fmtDate(to, { day: 'numeric', month: 'short' })}`}
          </b>
          {span !== 'all' && (
            <button type="button" onClick={() => step(1)} aria-label="Later" title="Later (→)">
              ›
            </button>
          )}
          {span !== 'all' && (today() < from || today() > to) && (
            <button type="button" className="ghost cal-back" onClick={() => setAnchor(today())}>
              Today
            </button>
          )}
          <select value={span} onChange={(e) => setSpan(e.target.value as Span)} aria-label="Shown">
            {SPANS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="card tt-card">
          {weeksOf(days)
            .filter((wdays) => span !== 'all' || wdays.some(filled))
            .map((wdays) => (
              <div key={wdays[0]} className="tt-week">
                <h3 className="tt-wk">{weekName(wdays[0])}</h3>
                {rowsOf(wdays, on, examsOn).map((r) => (
                  <div
                    key={r.from}
                    className={`day${r.from <= today() && today() <= r.to ? ' today' : ''}${r.kind !== 'days' ? ' quiet' : ''}`}
                  >
                    <div className="dlabel">{dayRange(r.from, r.to)}</div>
                    <div className="entries">
                      {r.kind === 'days' ? (
                        <>
                          {r.exams.map((e) => (
                            <ExamRow key={e.id} e={e} />
                          ))}
                          {r.entries.map((e) => (
                            <EntryRow
                              key={e.id}
                              e={e}
                              est={est.get(e.id) ?? []}
                              editing={editing?.id === e.id}
                              onEdit={() => setEditing(e)}
                              onDone={() => setEditing(null)}
                            />
                          ))}
                        </>
                      ) : (
                        <span className="sm mut">{r.kind === 'weekend' ? 'Weekend' : 'Nothing entered'}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          {span === 'all' && !days.some(filled) && <p className="sm mut">Nothing entered from this week on.</p>}
        </div>
        {[...est.keys()].some((id) => days.includes(s.timetable.find((e) => e.id === id)?.date ?? '')) && (
          <p className="sm mut">
            <span className="tchip est">≈ 050-07</span> is a guess from the order of the lessons: no questions are planned on it until you
            set the topics.
          </p>
        )}
      </section>
    </main>
  );
}
