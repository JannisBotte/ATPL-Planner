import { Link } from 'react-router-dom';
import { daysBetween, fmtDate, fmtMinutes } from '../../domain/dates';
import type { DayPlan, ISODate, Phase, PlannerState } from '../../domain/types';
import { DAY_LABEL, PHASE_LABEL } from '../labels';
import { PHASE_TIP, TIP } from '../tips';
import Icon from './Icon';
import Ring from './Ring';
import { MiniTimeline } from './TimelineBar';

/** The day at a glance, like an instrument panel: sets done and time left, the next exam, and where you are in the course. */
export default function DayPanel({
  state,
  plan,
  done,
  left,
  next,
  phase,
  lba,
  date,
}: {
  state: PlannerState;
  plan: DayPlan;
  done: number;
  /** Minutes of the sets still open. */
  left: number;
  next?: { name: string; date: ISODate; endDate: ISODate };
  phase: Phase;
  /** First LBA day. */
  lba?: ISODate;
  date: ISODate;
}) {
  const n = plan.tasks.length;
  const days = next ? daysBetween(date, next.date) : null;
  const all = n > 0 && done === n;
  return (
    <section className="panel" aria-label="Today at a glance">
      <div className="panel-day">
        <Ring value={n ? done / n : 0} size={84} width={9}>
          {all ? (
            <Icon name="check" />
          ) : (
            <b>
              {done}
              <small>/{n}</small>
            </b>
          )}
        </Ring>
        <div>
          <span className="panel-k" data-tip={TIP.timeLeft}>
            {all ? 'Today' : 'Time left'}
          </span>
          <b className="panel-v">{all ? 'All done' : fmtMinutes(left)}</b>
          <small>
            {done} of {n} sets done · {DAY_LABEL[plan.dayType]}, {fmtMinutes(plan.minutesAvailable + (plan.catchUp ?? 0))}
          </small>
        </div>
      </div>
      <Link className="panel-part" to="/exams">
        <span className="panel-k" data-tip={TIP.nextExam}>
          Next exam
        </span>
        <b className="panel-v">{days == null ? '–' : days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : `${days} days`}</b>
        <small>
          {next
            ? `${next.name}, ${fmtDate(next.date)}${next.endDate !== next.date ? ` – ${fmtDate(next.endDate)}` : ''}`
            : 'Add your exams'}
        </small>
      </Link>
      <div className="panel-part">
        <span className="panel-k" data-tip={TIP.phase}>
          Phase
        </span>
        <b className="panel-v">
          <span data-tip={PHASE_TIP[phase]}>{PHASE_LABEL[phase]}</span>
        </b>
        <MiniTimeline state={state} />
        {lba && daysBetween(date, lba) > 0 && <small>{daysBetween(date, lba)} days to the LBA</small>}
      </div>
    </section>
  );
}
