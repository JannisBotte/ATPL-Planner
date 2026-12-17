import { DAY_PART_HOURS, DAY_PART_LABEL } from '../../engine/habits';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtMinutes } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import type { ISODate, ResultLog, Task } from '../../domain/types';
import { useStore } from '../../store/useStore';
import { BANK_LABEL, MODE_LABEL } from '../labels';
import Icon from './Icon';

interface Props {
  task: Task;
  index: number;
  date: ISODate;
  log?: ResultLog;
  canSave: boolean;
  open: boolean;
  next: boolean;
  onToggle: () => void;
  onSaved: () => void;
}

export default function TaskCard({ task, index, date, log, canSave, open, next, onToggle, onSaved }: Props) {
  const addLog = useStore((s) => s.addLog);
  const [n, setN] = useState(String(log?.questions ?? task.questions));
  const [pct, setPct] = useState(log?.pct != null ? String(log.pct) : '');
  const [min, setMin] = useState(log?.minutes ? String(log.minutes) : '');
  const sub = SUBJECT[task.subject];
  const preview = task.mode === 'preview';
  const where = task.topics.length ? task.topics.join(', ') : 'all topics';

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
      pct: preview || pct === '' ? undefined : Math.max(0, Math.min(100, +pct)),
      minutes: min === '' ? undefined : Math.max(1, +min),
      taskId: task.id,
      source: 'manual',
    });
    onSaved();
  };

  const id = `task-${task.id}-${date}`;
  return (
    <li className={`task m-${task.mode}${log ? ' done' : ''}${next ? ' next' : ''}`}>
      <button className="task-head" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span className="num" aria-hidden="true">
          {log ? <Icon name="check" /> : index + 1}
        </span>
        <span className="task-title">
          <span className="tags">
            <span className="tag">{MODE_LABEL[task.mode]}</span>
            <span className="tag bank">{BANK_LABEL[task.bank]}</span>
            {task.when && (
              <span className="tag when" title={`Planned for the ${DAY_PART_LABEL[task.when].toLowerCase()}, ${DAY_PART_HOURS[task.when]}`}>
                {DAY_PART_LABEL[task.when]}
              </span>
            )}
            {next && (
              <span className="tag" style={{ ['--mc' as string]: 'var(--accent)' }}>
                Up next
              </span>
            )}
          </span>
          <h3>
            {sub.name} <span className="mut sm">· {where}</span>
          </h3>
          <span className="task-qm">
            <b>{task.questions} questions</b> · {fmtMinutes(task.minutes)}
          </span>
          {log && (
            <span className="saved">
              Done: {log.questions} questions{log.pct != null ? ` at ${log.pct} %` : ''}
              {log.minutes ? ` in ${fmtMinutes(log.minutes)}` : ''}
            </span>
          )}
        </span>
        <span className="task-q">
          <b>{task.questions}</b>
          <span>questions · {fmtMinutes(task.minutes)}</span>
        </span>
        <Icon name="chevron" className="icon chev" />
      </button>
      {open && (
        <div className="task-body" id={id}>
          <ol className="steps">
            {task.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
          <p className="why">
            <b>Why today:</b> {task.reason}
            {task.when && (
              <>
                {' '}
                <b>When:</b> {DAY_PART_LABEL[task.when].toLowerCase()} ({DAY_PART_HOURS[task.when]}), learned from when you score best.
              </>
            )}
          </p>
          {canSave ? (
            <form className={`save${preview ? ' two' : ''}`} onSubmit={save} aria-label={`Save set ${index + 1}`}>
              <label>
                Questions done
                <input type="number" inputMode="numeric" min={0} max={999} value={n} onChange={(e) => setN(e.target.value)} />
              </label>
              {!preview && (
                <label>
                  Correct %
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100}
                    value={pct}
                    placeholder="e.g. 80"
                    onChange={(e) => setPct(e.target.value)}
                  />
                </label>
              )}
              <label>
                Minutes
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={600}
                  value={min}
                  placeholder="optional"
                  onChange={(e) => setMin(e.target.value)}
                />
              </label>
              <button className={log ? '' : 'pri'} type="submit">
                <Icon name="check" />
                {log ? 'Update' : 'Mark as done'}
              </button>
            </form>
          ) : null}
          {canSave && !preview ? (
            <p className="sm">
              <Link to={`/add?task=${encodeURIComponent(task.id)}&date=${date}`}>
                Enter full result (correct answers, unanswered, time)
              </Link>
            </p>
          ) : !canSave ? (
            <p className="sm mut">You can save the result on that day.</p>
          ) : null}
        </div>
      )}
    </li>
  );
}
