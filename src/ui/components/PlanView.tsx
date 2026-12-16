import { fmtMinutes } from '../../domain/dates';
import type { DayPlan, ISODate } from '../../domain/types';
import { useStore } from '../../store/useStore';
import { entriesOn } from '../../engine/phases';
import { LESSON_LABEL } from '../labels';
import { SUBJECT } from '../../domain/syllabus';
import { usePlanner } from '../hooks';
import TaskCard from './TaskCard';

export default function PlanView({ plan, date, canSave }: { plan: DayPlan; date: ISODate; canSave: boolean }) {
  const logs = useStore((s) => s.logs);
  const state = usePlanner();
  const lessons = entriesOn(state, date);
  const done = plan.tasks.filter((t) => logs.some((l) => l.date === date && l.taskId === t.id)).length;
  const used = plan.tasks.reduce((a, t) => a + t.minutes, 0);
  return (
    <section>
      {lessons.length > 0 && (
        <p className="note">
          <b>At school:</b>{' '}
          {lessons
            .map((e) => `${LESSON_LABEL[e.kind]}${e.subject ? ' ' + SUBJECT[e.subject].short : ''}${e.title ? ' (' + e.title + ')' : ''}`)
            .join(' · ')}
        </p>
      )}
      {plan.notes.map((n, i) => (
        <p key={i} className="note">
          {n}
        </p>
      ))}
      {plan.tasks.length > 0 && (
        <>
          <div className="shd">
            <h2>Sets</h2>
            <span className="sm mut">
              {done} of {plan.tasks.length} saved · about {fmtMinutes(used)} of {fmtMinutes(plan.minutesAvailable)}
            </span>
          </div>
          <ol className="tasks">
            {plan.tasks.map((t, i) => (
              <TaskCard
                key={t.id + date}
                task={t}
                index={i}
                date={date}
                canSave={canSave}
                log={logs.find((l) => l.date === date && l.taskId === t.id)}
              />
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
