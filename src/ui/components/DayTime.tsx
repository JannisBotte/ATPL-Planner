import { useState } from 'react';
import { fmtMinutes } from '../../domain/dates';
import type { ISODate } from '../../domain/types';
import { phaseOf, usualMinutes } from '../../engine/phases';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';

const CHOICES = [30, 60, 90, 120, 180];

/** "No time today": the day as a rest day or with less (or more) time; the plan of the next days takes up the rest. */
export default function DayTime({ date, label = 'Different time today?', folded }: { date: ISODate; label?: string; folded?: boolean }) {
  const [open, setOpen] = useState(false);
  const s = usePlanner();
  const setMinutes = useStore((x) => x.setDayMinutes);
  const toggleRest = useStore((x) => x.toggleRestDay);
  const info = phaseOf(date, s);
  if (info.phase === 'before' || info.phase === 'after' || info.phase === 'pt') return null;
  const rest = s.settings.restDays.includes(date);
  const set = rest ? null : s.settings.dayMinutes?.[date];
  const usual = usualMinutes(date, { ...s, settings: { ...s.settings, restDays: [] } }, info);
  const choices = CHOICES.filter((m) => m !== usual);
  const pressed = (v: number | 'rest' | 'usual') => (v === 'rest' ? rest : v === 'usual' ? !rest && set == null : set === v);
  const pick = (v: number | 'rest' | 'usual') => {
    if (pressed(v)) return;
    setOpen(true);
    if (v === 'rest') return toggleRest(date);
    if (rest) toggleRest(date);
    setMinutes(date, v === 'usual' ? null : v);
  };
  // on Today it stays a quiet link until you need it, or while the day has its own time
  if (folded && !open && !rest && set == null)
    return (
      <div className="day-time">
        <button type="button" className="link day-time-open" aria-expanded={false} onClick={() => setOpen(true)}>
          {label}
        </button>
      </div>
    );
  return (
    <div className="day-time">
      <span className="sm mut">{label}</span>
      <div className="seg day-time-seg" role="group" aria-label="Study time for this day">
        <button type="button" aria-pressed={pressed('rest')} onClick={() => pick('rest')}>
          Rest day
        </button>
        {choices.map((m) => (
          <button key={m} type="button" aria-pressed={pressed(m)} onClick={() => pick(m)}>
            {fmtMinutes(m)}
          </button>
        ))}
        <button type="button" aria-pressed={pressed('usual')} onClick={() => pick('usual')}>
          As usual · {fmtMinutes(usual)}
        </button>
      </div>
      {(rest || set != null) && <span className="sm mut">The next days take up what is left.</span>}
    </div>
  );
}
