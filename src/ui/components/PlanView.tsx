import { useState } from 'react';
import { SUBJECT } from '../../domain/syllabus';
import type { DayPlan, ISODate } from '../../domain/types';
import { entriesOn, topicsOf } from '../../engine/phases';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';
import { LESSON_LABEL } from '../labels';
import Icon from './Icon';
import TaskCard from './TaskCard';

/** What is on at school that day, in time order. */
export function SchoolLine({ date }: { date: ISODate }) {
  const state = usePlanner();
  const es = entriesOn(state, date).sort((a, b) => ((a.start ?? '') < (b.start ?? '') ? -1 : 1));
  if (!es.length) return null;
  return (
    <div className="callout">
      <Icon name="school" />
      <div className="school">
        {es.map((e) => {
          const topics = topicsOf(state, e);
          return (
            <span key={e.id}>
              {e.start && (
                <b>
                  {e.start}
                  {e.end ? `–${e.end}` : ''}{' '}
                </b>
              )}
              {e.subject ? SUBJECT[e.subject].name : LESSON_LABEL[e.kind]}
              {e.title && e.subject ? <span className="mut"> · {e.title}</span> : e.title ? ` · ${e.title}` : ''}
              {topics.length ? <span className="mut"> ({topics.join(', ')})</span> : null}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export default function PlanView({ plan, date, canSave }: { plan: DayPlan; date: ISODate; canSave: boolean }) {
  const logs = useStore((s) => s.logs);
  const logOf = (id: string) => logs.find((l) => l.date === date && l.taskId === id);
  const nextId = canSave ? plan.tasks.find((t) => !logOf(t.id))?.id : undefined;
  // undefined: follow the next open set; null: all closed; an id: that set open
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const openId = open === undefined ? nextId : open;
  return (
    <section aria-label="Sets">
      {plan.notes.map((n, i) => (
        <p key={i} className="callout">
          <Icon name="info" />
          <span>{n}</span>
        </p>
      ))}
      {plan.tasks.length > 0 && (
        <ol className="tasks">
          {plan.tasks.map((t, i) => (
            <TaskCard
              key={t.id + date}
              task={t}
              index={i}
              date={date}
              canSave={canSave}
              log={logOf(t.id)}
              next={t.id === nextId}
              open={openId === t.id}
              onToggle={() => setOpen(openId === t.id ? null : t.id)}
              onSaved={() => setOpen(undefined)}
            />
          ))}
        </ol>
      )}
    </section>
  );
}
