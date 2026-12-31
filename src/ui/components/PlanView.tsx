import { useState } from 'react';
import { Link } from 'react-router-dom';
import { today } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import type { DayPlan, ISODate, TimetableEntry } from '../../domain/types';
import { entriesOn } from '../../engine/phases';
import { untoldSubjects } from '../../engine/planner';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';
import { LESSON_LABEL } from '../labels';
import Icon from './Icon';
import TaskCard from './TaskCard';
import { taskResult } from '../../domain/taskResult';
import { doneIds } from '../../engine/setDone';
import TopicPicker, { type PickedTopics } from './TopicPicker';

/** Set what a lesson covered: then it gets its own ATPLQ set. */
export function LessonTopics({ entry, onDone }: { entry: TimetableEntry; onDone: () => void }) {
  const upsert = useStore((s) => s.upsertEntry);
  const [v, setV] = useState<PickedTopics>({ topics: entry.topics ?? [], subtopics: entry.subtopics ?? [] });
  const save = (p: PickedTopics) => {
    // today's plan follows by itself (see useLivePlan)
    upsert({ ...entry, topics: p.topics, subtopics: p.subtopics.length ? p.subtopics : undefined });
    onDone();
  };
  return (
    <div className="lesson-topics">
      <p className="sm mut">
        What did this lesson cover? Tick topics, or open a topic to pick subtopics. It then gets a FreeTAS set and an ATPLQ set that
        evening.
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
  // a holiday has nothing to set and no times: a quiet line, so the sets stay near the top
  if (es.every((e) => e.kind === 'holiday'))
    return (
      <p className="sm mut pt-line">
        <Icon name="school" /> {LESSON_LABEL.holiday}
        {es[0].title && es[0].title !== LESSON_LABEL.holiday ? ` · ${es[0].title}` : ''}
      </p>
    );
  return (
    <div className="callout school-line">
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
        {edited && <LessonTopics entry={edited} onDone={() => setEditing(null)} />}
      </div>
    </div>
  );
}

/** Notes that ask something of you. */
const ASKS = /^(No new questions yet|Nothing to practise yet)/;

/** What is to do or to know stands in a box above the sets; how a day with sets was planned is a quiet line. */
function Notes({ notes, fold }: { notes: string[]; fold: boolean }) {
  const shown = fold ? notes.filter((n) => ASKS.test(n)) : notes;
  return (
    <>
      {shown.length > 0 && (
        <div className="callout day-notes">
          <Icon name="info" />
          <div>
            {shown.map((n) => (
              <p key={n}>
                {n}
                {untoldSubjects(n).map((c) => (
                  <span key={c}>
                    {' '}
                    <Link to={`/subjects?open=${c}`}>Open {SUBJECT[c].short}</Link>
                  </span>
                ))}
              </p>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function Planned({ notes }: { notes: string[] }) {
  const why = notes.filter((n) => !ASKS.test(n));
  if (!why.length) return null;
  return (
    <details className="day-why">
      <summary>How this day was planned</summary>
      {why.map((n) => (
        <p key={n}>{n}</p>
      ))}
    </details>
  );
}

export default function PlanView({
  plan,
  date,
  canSave,
  hideNote,
  later,
}: {
  plan: DayPlan;
  date: ISODate;
  canSave: boolean;
  /** notes another card on the page already tells */
  hideNote?: (note: string) => boolean;
  /** the sets wait for something else first: all stay closed, under this title */
  later?: string;
}) {
  const logs = useStore((s) => s.logs);
  const logOf = (id: string) => taskResult(logs, date, id);
  const doneSet = doneIds(logs, date, plan.tasks);
  // a day behind you has no "next" set: nothing opens by itself there
  const nextId = canSave && !later && date >= today() ? plan.tasks.find((t) => !doneSet.has(t.id))?.id : undefined;
  // undefined: follow the next open set; null: all closed; an id: that set open
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const openId = open === undefined ? nextId : open;
  // all done: the sets fold into one line, so what comes next is near the top
  const allDone = canSave && plan.tasks.length > 0 && doneSet.size === plan.tasks.length;
  const [showDone, setShowDone] = useState(false);
  const folded = allDone && !showDone;
  const notes = plan.notes.filter((n) => !hideNote?.(n));
  const fold = plan.tasks.length > 0 && !['pt', 'eve', 'lba'].includes(plan.phase);
  return (
    <section aria-label="Sets">
      <h2 className={later && plan.tasks.length ? 'sets-later' : 'unseen'}>{later ?? 'Sets'}</h2>
      {/* notes on how the day was planned: moot once every set is done, back when the sets are unfolded */}
      {!folded && <Notes notes={notes} fold={fold} />}
      {fold && !folded && <Planned notes={notes} />}
      {allDone && (
        <button type="button" className="done-fold" aria-expanded={!folded} onClick={() => setShowDone(!showDone)}>
          <span className="tick">
            <Icon name="check" />
          </span>
          <span>
            <b>
              {date !== today()
                ? plan.tasks.length === 1
                  ? 'The set, done'
                  : `All ${plan.tasks.length} sets done`
                : plan.tasks.length === 1
                  ? 'Today’s set'
                  : `Today’s ${plan.tasks.length} sets`}
            </b>
          </span>
          <span className="sm mut more">{folded ? 'Show' : 'Hide'}</span>
        </button>
      )}
      {plan.tasks.length > 0 && !folded && (
        <ol className="tasks">
          {plan.tasks.map((t, i) => (
            <TaskCard
              key={t.id + date}
              task={t}
              index={i}
              date={date}
              canSave={canSave}
              log={logOf(t.id)}
              done={doneSet.has(t.id)}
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
