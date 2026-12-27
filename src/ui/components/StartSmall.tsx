import { addDays } from '../../domain/dates';
import { useMemo } from 'react';
import type { DayPlan, ISODate } from '../../domain/types';
import { missedInARow, runOf } from '../../engine/momentum';
import { CATCH_UP_NOTE, isCatchUpNote } from '../../engine/planner';
import { doneOn } from '../../engine/setDone';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';
import { useTimer } from '../timer';
import Icon from './Icon';

export const START_MIN = 15;
/** Exam days and the day before the LBA: nothing about what stayed open. */
const CALM = ['pt', 'eve', 'lba'];

/**
 * For the days it is hard to begin: "just 15 minutes" on the next set. After an empty study day it says so calmly
 * ("never miss twice") and shows your own reason. Gone once today has a result or a timer runs.
 */

/** What StartSmall shows for the day: nothing, the quiet line, or the comeback callout after empty study days. */
export function useStartSmall(plan: DayPlan, date: ISODate) {
  const s = usePlanner();
  const logs = useStore((x) => x.logs);
  const running = useTimer((x) => !!x.timer && x.timer.date === date);
  const missed = useMemo(() => missedInARow(s, date), [s, date]);
  const next = plan.tasks.find((t) => !doneOn(logs, date, t));
  const shown = !!next && !running && !logs.some((l) => l.date === date && l.mode !== 'preview');
  return { next: shown ? next : undefined, missed, comeback: shown && missed > 0 && !CALM.includes(plan.phase) };
}

export default function StartSmall({ plan, date }: { plan: DayPlan; date: ISODate }) {
  const why = useStore((x) => x.settings.motivation?.why);
  const start = useTimer((x) => x.start);
  const { next, missed: days, comeback } = useStartSmall(plan, date);
  const missed = comeback ? days : 0;
  const s = usePlanner();
  const kept = useMemo(
    () => missed === 1 && s.settings.motivation?.game !== false && runOf(s, date).saved.has(addDays(date, -1)),
    [s, date, missed],
  );
  if (!next) return null;
  const catchUp = plan.notes.find(isCatchUpNote)?.replace(`${CATCH_UP_NOTE} about`, 'About');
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
      <button type="button" className="link" onClick={go}>
        Just {START_MIN} minutes
      </button>
    );
  return (
    <section className="callout start-small comeback" role="status">
      <Icon name="refresh" />
      <div>
        <p>
          {missed === 1 ? (
            <>
              <b>{kept ? 'Yesterday stayed empty, but a joker kept your run.' : 'Yesterday stayed empty.'}</b> Never miss twice: one short
              set today keeps you going.
            </>
          ) : (
            <>
              <b>{missed > 7 ? 'Good to have you back.' : `${missed} study days stayed empty.`}</b> No need to catch up all at once: start
              small, the rest follows.
            </>
          )}
        </p>
        {catchUp && <p className="sm mut">{catchUp}</p>}
        {why && <p className="why-line">“{why}”</p>}
        <div className="start-row">
          {button}
          <span className="sm mut start-hint">
            Starts the timer on your next set. After {START_MIN} minutes you can stop: today counts.
          </span>
        </div>
      </div>
    </section>
  );
}
