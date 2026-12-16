import { useState } from 'react';
import { fmtMinutes } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import type { ISODate, ResultLog, Task } from '../../domain/types';
import { useStore } from '../../store/useStore';
import { BANK_LABEL, MODE_LABEL } from '../labels';

interface Props {
  task: Task;
  index: number;
  date: ISODate;
  log?: ResultLog;
  canSave: boolean;
}

export default function TaskCard({ task, index, date, log, canSave }: Props) {
  const addLog = useStore((s) => s.addLog);
  const [n, setN] = useState(String(log?.questions ?? task.questions));
  const [pct, setPct] = useState(log?.pct != null ? String(log.pct) : '');
  const [min, setMin] = useState(log?.minutes ? String(log.minutes) : '');
  const sub = SUBJECT[task.subject];

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const q = Math.max(0, Math.round(+n || 0));
    if (!q) return;
    addLog({
      date,
      bank: task.bank,
      subject: task.subject,
      topics: task.topics,
      subtopics: task.subtopics,
      mode: task.mode,
      questions: q,
      pct: pct === '' ? undefined : Math.max(0, Math.min(100, +pct)),
      minutes: min === '' ? undefined : Math.max(1, +min),
      taskId: task.id,
      source: 'manual',
    });
  };

  return (
    <li className={`task m-${task.mode}${log ? ' done' : ''}`}>
      <span className="num" aria-hidden="true">
        {log ? '✓' : index + 1}
      </span>
      <div>
        <span className="tag bank">{BANK_LABEL[task.bank]}</span>
        <span className="tag">{MODE_LABEL[task.mode]}</span>
        <h3 style={{ marginTop: 6 }}>
          {sub.short} · {sub.name}
        </h3>
        <p className="qbig">
          {task.questions} <small>questions · about {fmtMinutes(task.minutes)}</small>
        </p>
        <ol className="steps">
          {task.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
        <p className="why">
          <b>Why today:</b> {task.reason}
        </p>
      </div>
      {canSave ? (
        <form className="save" onSubmit={save} aria-label={`Save result of set ${index + 1}`}>
          <label>
            Done
            <input type="number" inputMode="numeric" min={0} max={999} value={n} onChange={(e) => setN(e.target.value)} />
          </label>
          <label>
            Result %
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              value={pct}
              placeholder="%"
              onChange={(e) => setPct(e.target.value)}
            />
          </label>
          <label>
            Minutes
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={600}
              value={min}
              placeholder="opt."
              onChange={(e) => setMin(e.target.value)}
            />
          </label>
          <button className={log ? '' : 'pri'} type="submit">
            {log ? 'Update result' : 'Save result'}
          </button>
          {log && (
            <span className="saved">
              ✓ {log.questions} questions{log.pct != null ? ` at ${log.pct} %` : ''}
              {log.minutes ? ` in ${fmtMinutes(log.minutes)}` : ''}
            </span>
          )}
        </form>
      ) : (
        <p className="sm mut">You save the result on that day.</p>
      )}
    </li>
  );
}
