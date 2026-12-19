import { useMemo } from 'react';
import type { DayPlan, ISODate } from '../../domain/types';
import { missedInARow } from '../../engine/momentum';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';
import { useTimer } from '../timer';
import Icon from './Icon';

export const START_MIN = 15;

/**
 * For the days it is hard to begin: "just 15 minutes" on the next set. After an empty study day it says so calmly
 * ("never miss twice") and shows your own reason. Gone once today has a result or a timer runs.
 */
/** The planner's own catch-up note; the comeback callout tells it, so the plan need not repeat it. */
export const isCatchUpNote = (n: string) => n.startsWith('Catching up:');

/** What StartSmall shows for the day: nothing, the quiet line, or the comeback callout after empty study days. */
export function useStartSmall(plan: DayPlan, date: ISODate) {
  const s = usePlanner();
  const logs = useStore((x) => x.logs);
  const running = useTimer((x) => !!x.timer && x.timer.date === date);
  const missed = useMemo(() => missedInARow(s, date), [s, date]);
  const next = plan.tasks.find((t) => !logs.some((l) => l.date === date && l.taskId === t.id));
  const shown = !!next && !running && !logs.some((l) => l.date === date && l.mode !== 'preview');
  return { next: shown ? next : undefined, missed, comeback: shown && missed > 0 };
}

export default function StartSmall({ plan, date }: { plan: DayPlan; date: ISODate }) {
  const why = useStore((x) => x.settings.motivation?.why);
  const start = useTimer((x) => x.start);
  const { next, missed } = useStartSmall(plan, date);
  if (!next) return null;
  const catchUp = plan.notes.find(isCatchUpNote)?.replace(/^Catching up: about/, 'About');
  const go = () => {
    start(date, next.id, START_MIN);
    // the next set is the open one: bring it into view with its timer
    requestAnimationFrame(() => document.querySelector('.task.next')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const button = (
    <button type="button" className={missed ? 'pri' : 'ghost'} onClick={go}>
      <Icon name="timer" />
      Just {START_MIN} minutes
    </button>
  );
  if (!missed)
    return (
      <div className="start-small quiet">
        <span className="sm mut">Hard to start?</span>
        {button}
      </div>
    );
  return (
    <section className="callout start-small comeback" role="status">
      <Icon name="refresh" />
      <div>
        <p>
          {missed === 1 ? (
            <>
              <b>Yesterday stayed empty.</b> Never miss twice: one short set today keeps you going.
            </>
          ) : (
            <>
              <b>{missed} study days stayed empty.</b> No need to catch up all at once: start small, the rest follows.
            </>
          )}
        </p>
        {catchUp && <p className="sm mut">{catchUp}</p>}
        {why && <p className="why-line">“{why}”</p>}
        <div className="start-row">
          {button}
          <span className="sm mut">Starts the timer on your next set. After {START_MIN} minutes you can stop: today counts.</span>
        </div>
      </div>
    </section>
  );
}
