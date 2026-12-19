import { useMemo } from 'react';
import { fmtMinutes } from '../../domain/dates';
import type { ISODate } from '../../domain/types';
import { holidayAsk } from '../../domain/season';
import { minutesAvailable } from '../../engine/phases';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';
import Icon from './Icon';

/**
 * A week before Christmas, once: 24 to 26 December are planned like any other day. Take them off in one tap
 * (the plan works around them), or keep studying. Either answer is remembered.
 */
export default function HolidayAsk({ date }: { date: ISODate }) {
  const s = usePlanner();
  const answer = useStore((x) => x.answerAsk);
  const ask = holidayAsk(date);
  const asked = !!ask && (s.settings.asked ?? []).includes(ask.id);
  const minutes = useMemo(() => (ask && !asked ? ask.days.reduce((a, d) => a + minutesAvailable(d, s), 0) : 0), [ask?.id, asked, s]);
  if (!ask || asked || !minutes) return null;
  return (
    <section className="callout holiday-ask" role="status">
      <Icon name="calendar" />
      <div>
        <p>
          <b>Christmas is coming.</b> 24 to 26 December are planned as study days, about {fmtMinutes(minutes)} in all. Take them off? The
          plan works around them; reviews due then come a little later.
        </p>
        <div className="start-row">
          <button type="button" className="pri" onClick={() => answer(ask.id, ask.days)}>
            Take 24–26 Dec off
          </button>
          <button type="button" className="ghost" onClick={() => answer(ask.id)}>
            Keep studying
          </button>
        </div>
        <p className="sm mut">Single days: Calendar › Plan rest days.</p>
      </div>
    </section>
  );
}
