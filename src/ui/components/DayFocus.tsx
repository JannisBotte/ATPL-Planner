import { useState } from 'react';
import { SUBJECTS, SUBJECT } from '../../domain/syllabus';
import type { FocusDay, ISODate, SubjectCode } from '../../domain/types';
import { phaseOf, writtenSubjects } from '../../engine/phases';
import { FOCUS_MOST, suggestedFocus } from '../../engine/planner';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';

/** Optional: give a day mostly or wholly to one subject. */
export default function DayFocus({ date, folded }: { date: ISODate; folded?: boolean }) {
  const s = usePlanner();
  const setFocus = useStore((x) => x.setFocusDay);
  const focus = s.settings.focusDays?.[date] ?? null;
  const [open, setOpen] = useState(false);
  // the subject that most needs a day of its own comes first; worked out once, when the picker appears
  const [subject, setSubject] = useState<SubjectCode>(() => focus?.subject ?? suggestedFocus(s, date));
  const phase = phaseOf(date, s).phase;
  if (phase !== 'course' && phase !== 'sprint') return null;
  if (s.settings.restDays.includes(date)) return null;
  const pick = (share: FocusDay['share'] | null, code = subject) => {
    setOpen(true);
    setFocus(date, share ? { subject: code, share } : null);
  };
  if (folded && !open && !focus)
    return (
      <div className="day-time">
        <button type="button" className="link day-time-open" aria-expanded={false} onClick={() => setOpen(true)}>
          Focus day
        </button>
      </div>
    );
  return (
    <div className="day-time day-focus">
      <span className="sm mut">Focus day (optional)</span>
      <div className="day-focus-row">
        <select
          aria-label="Focus subject"
          value={subject}
          onChange={(e) => {
            const code = e.target.value as SubjectCode;
            setSubject(code);
            if (focus) pick(focus.share, code);
          }}
        >
          {SUBJECTS.filter((x) => x.code === subject || !writtenSubjects(s, date).has(x.code)).map((x) => (
            <option key={x.code} value={x.code}>
              {x.code} {x.name}
            </option>
          ))}
        </select>
        <div className="seg day-time-seg" role="group" aria-label="How much of the day">
          <button type="button" aria-pressed={!focus} onClick={() => pick(null)}>
            Off
          </button>
          <button type="button" aria-pressed={focus?.share === 'most'} onClick={() => pick('most')}>
            Mostly · {Math.round(FOCUS_MOST * 100)} %
          </button>
          <button type="button" aria-pressed={focus?.share === 'all'} onClick={() => pick('all')}>
            All day
          </button>
        </div>
      </div>
      {focus && (
        <span className="sm mut">
          {focus.share === 'all'
            ? `Only ${SUBJECT[focus.subject].short} on this day; the other subjects and their reviews move to the next days.`
            : `Most of the day goes to ${SUBJECT[focus.subject].short}; the rest keeps the other subjects going.`}
        </span>
      )}
    </div>
  );
}
