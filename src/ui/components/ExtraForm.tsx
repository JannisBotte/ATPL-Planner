import { useState } from 'react';
import { SUBJECT, SUBJECTS } from '../../domain/syllabus';
import type { Bank, ISODate, Mode, SubjectCode } from '../../domain/types';
import { useStore } from '../../store/useStore';
import { BANK_LABEL, MODE_LABEL } from '../labels';

/** Questions done on top of the plan. */
export default function ExtraForm({ date }: { date: ISODate }) {
  const addLog = useStore((s) => s.addLog);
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
    addLog({
      date,
      bank,
      subject,
      topics: topic ? [topic] : [],
      mode,
      questions: q,
      pct: pct === '' ? undefined : Math.max(0, Math.min(100, +pct)),
      source: 'manual',
    });
    setMsg(`Saved: ${q} questions in ${SUBJECT[subject].short}.`);
    setPct('');
  };

  return (
    <form className="card" onSubmit={save}>
      <h3>Extra questions</h3>
      <p className="sm mut" style={{ margin: '4px 0 10px' }}>
        Questions you did on top of the plan. They count for your coverage and scores; the next days adapt.
      </p>
      <div className="grid">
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
          <select value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">All topics</option>
            {SUBJECT[subject].topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id} {t.title}
              </option>
            ))}
          </select>
        </label>
        <label className="f">
          Type
          <select value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
            {Object.entries(MODE_LABEL).map(([k, l]) => (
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
