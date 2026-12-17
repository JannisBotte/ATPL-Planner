import { useState } from 'react';
import { today } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import type { DayPlan, ISODate, TimetableEntry } from '../../domain/types';
import { entriesOn } from '../../engine/phases';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';
import { LESSON_LABEL } from '../labels';
import Icon from './Icon';
import TaskCard from './TaskCard';
import TopicPicker, { type PickedTopics } from './TopicPicker';

/** Set what a lesson covered: then it gets its own FreeTAS and ATPLQ sets. */
function LessonTopics({ entry, date, onDone }: { entry: TimetableEntry; date: ISODate; onDone: () => void }) {
  const upsert = useStore((s) => s.upsertEntry);
  const rebuild = useStore((s) => s.rebuildToday);
  const [v, setV] = useState<PickedTopics>({ topics: entry.topics ?? [], subtopics: entry.subtopics ?? [] });
  const save = (p: PickedTopics) => {
    upsert({ ...entry, topics: p.topics, subtopics: p.subtopics.length ? p.subtopics : undefined });
    // today's plan follows, unless a set of it is already ticked off
    const s = useStore.getState();
    const plan = s.plans[date];
    const ticked = plan && s.logs.some((l) => l.date === date && plan.tasks.some((t) => t.id === l.taskId));
    if (date === today() && !ticked) rebuild();
    onDone();
  };
  return (
    <div className="lesson-topics">
      <p className="sm mut">
        What did this lesson cover? Tick topics, or open a topic to pick subtopics. Its FreeTAS questions then come first, then ATPLQ.
      </p>
      <TopicPicker subject={entry.subject!} value={v} onChange={setV} />
      <div className="row">
        <button type="button" className="pri" onClick={() => save(v)}>
          Save
        </button>
        {(entry.topics?.length ?? 0) > 0 && (
          <button type="button" onClick={() => save({ topics: [], subtopics: [] })}>
            Clear
          </button>
        )}
        <button type="button" className="ghost" onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** What is on at school that day, in time order, with a way to set what each lesson covered. */
export function SchoolLine({ date }: { date: ISODate }) {
  const state = usePlanner();
  const [editing, setEditing] = useState<string | null>(null);
  const es = entriesOn(state, date).sort((a, b) => ((a.start ?? '') < (b.start ?? '') ? -1 : 1));
  if (!es.length) return null;
  const edited = es.find((e) => e.id === editing);
  const plan = state.plans[date];
  const ticked = date === today() && plan && state.logs.some((l) => l.date === date && plan.tasks.some((t) => t.id === l.taskId));
  return (
    <div className="callout">
      <Icon name="school" />
      <div className="school">
        {es.map((e) => {
          const set = e.subtopics?.length ? e.subtopics : (e.topics ?? []);
          const canSet = e.kind === 'class' && !!e.subject;
          return (
            <span key={e.id}>
              {e.start && (
                <b>
                  {e.start}
                  {e.end ? `–${e.end}` : ''}{' '}
                </b>
              )}
              {e.subject ? SUBJECT[e.subject].name : LESSON_LABEL[e.kind]}
              {/* the lesson's own title only where it says more than the subject's name */}
              {e.title && e.subject
                ? e.title.trim().toLowerCase() !== SUBJECT[e.subject].name.toLowerCase() && <span className="mut"> · {e.title}</span>
                : e.title
                  ? ` · ${e.title}`
                  : ''}
              {set.length ? (
                <span className="mut"> ({set.join(', ')})</span>
              ) : canSet ? (
                <span className="mut sm"> · topics not set</span>
              ) : null}
              {canSet && editing !== e.id && (
                <button type="button" className="ghost sm set-topics" onClick={() => setEditing(e.id)}>
                  {set.length ? 'Edit topics' : 'Set topics'}
                </button>
              )}
            </span>
          );
        })}
        {edited && <LessonTopics entry={edited} date={date} onDone={() => setEditing(null)} />}
        {ticked && editing && (
          <p className="sm mut">A set of today is done already: press “Rebuild today’s plan” below to use the new topics.</p>
        )}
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
