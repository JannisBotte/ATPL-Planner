import { useState } from 'react';
import { SUBJECT, SUBJECTS } from '../../domain/syllabus';
import type { Bank, ISODate, Mode, SubjectCode } from '../../domain/types';
import { useStore } from '../../store/useStore';
import { BANK_LABEL, MODE_LABEL } from '../labels';

const now = () => new Date().toTimeString().slice(0, 5);

/**
 * A result entered by hand: questions done on top of the plan (on Today), or any set or test on any
 * day (on History, with `pickDate`).
 */
export default function ExtraForm({ date, pickDate = false }: { date: ISODate; pickDate?: boolean }) {
  const addLog = useStore((s) => s.addLog);
  const [day, setDay] = useState<string>(date);
  const [time, setTime] = useState(now);
  const [sub, setSub] = useState('');
  const [bank, setBank] = useState<Bank>('atplq');
  const [subject, setSubject] = useState<SubjectCode>('010');
  const [topic, setTopic] = useState('');
  const [mode, setMode] = useState<Mode>('unseen');
  const [n, setN] = useState('20');
  const [pct, setPct] = useState('');
  const [msg, setMsg] = useState('');

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const q = Math.round(+n || 0);
    if (q < 1) return setMsg('Enter how many questions you did.');
    if (pickDate && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return setMsg('Pick a date.');
    const at = pickDate ? new Date(`${day}T${time || '12:00'}`).toISOString() : new Date().toISOString();
    addLog({
      date: pickDate ? day : date,
      at,
      bank,
      subject,
      topics: topic ? [topic] : [],
      subtopics: topic && sub ? [sub] : undefined,
      mode,
      questions: q,
      pct: pct === '' ? undefined : Math.max(0, Math.min(100, +pct)),
      source: 'manual',
    });
    setMsg(`Saved: ${q} questions in ${SUBJECT[subject].short}${pickDate ? ` on ${day}` : ''}.`);
    setPct('');
  };

  return (
    <form onSubmit={save} aria-label="Extra questions">
      <p className="sm mut" style={{ margin: '0 0 10px' }}>
        {pickDate
          ? 'Any set or mock exam you did. It counts for your coverage and scores; the plan adapts from the next day.'
          : 'Questions you did on top of the plan. They count for your coverage and scores; the next days adapt.'}
      </p>
      <div className="grid">
        {pickDate && (
          <>
            <label className="f">
              Date
              <input type="date" value={day} max={date} onChange={(e) => setDay(e.target.value)} />
            </label>
            <label className="f">
              Time
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
          </>
        )}
        <label className="f">
          Bank
          <select value={bank} onChange={(e) => setBank(e.target.value as Bank)}>
            {Object.entries(BANK_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="f">
          Subject
          <select
            value={subject}
            onChange={(e) => {
              setSubject(e.target.value as SubjectCode);
              setTopic('');
              setSub('');
            }}
          >
            {SUBJECTS.map((s) => (
              <option key={s.code} value={s.code}>
                {s.short} · {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="f">
          Topic
          <select
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value);
              setSub('');
            }}
          >
            <option value="">All topics</option>
            {SUBJECT[subject].topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id} {t.title}
              </option>
            ))}
          </select>
        </label>
        {topic && (
          <label className="f">
            Subtopic
            <select value={sub} onChange={(e) => setSub(e.target.value)}>
              <option value="">Whole topic</option>
              {SUBJECT[subject].topics
                .find((t) => t.id === topic)
                ?.subtopics.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.id} {x.title}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label className="f">
          Type
          <select value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
            {Object.entries(MODE_LABEL)
              .filter(([k]) => k !== 'preview')
              .map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
          </select>
        </label>
        <label className="f">
          Questions
          <input type="number" inputMode="numeric" min={1} max={999} value={n} onChange={(e) => setN(e.target.value)} />
        </label>
        <label className="f">
          Result %
          <input type="number" inputMode="numeric" min={0} max={100} value={pct} onChange={(e) => setPct(e.target.value)} />
        </label>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="pri" type="submit">
          Save
        </button>
        <span className="sm mut" role="status">
          {msg}
        </span>
      </div>
    </form>
  );
}
