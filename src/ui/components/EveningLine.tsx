import { fmtMinutes } from '../../domain/dates';
import type { DayPlan } from '../../domain/types';
import { eveningOf } from '../../engine/evening';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';

const clock = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;

/** Late in the day with more open than fits: what still does, and one tap to plan just that. */
export default function EveningLine({ plan }: { plan: DayPlan }) {
  const s = usePlanner();
  const setMinutes = useStore((x) => x.setDayMinutes);
  const at = new Date();
  const now = at.getHours() * 60 + at.getMinutes();
  const e = eveningOf(s, plan, now);
  if (!e) return null;
  return (
    <div className="evening-line" role="status">
      <span>
        {e.end - now >= 30 ? (
          <>
            Until {clock(e.end)} about <b>{fmtMinutes(e.room)}</b> still fit.
          </>
        ) : (
          <>It’s late: a short set still counts.</>
        )}{' '}
        <span className="mut">The next days take the rest.</span>
      </span>
      <button type="button" onClick={() => setMinutes(plan.date, e.minutes)}>
        Plan {fmtMinutes(e.room)}
      </button>
    </div>
  );
}
