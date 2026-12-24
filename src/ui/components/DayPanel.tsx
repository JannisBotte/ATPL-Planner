import { Link } from 'react-router-dom';
import { daysBetween, fmtDate, fmtMinutes } from '../../domain/dates';
import type { DayPlan, ISODate, Phase, PlannerState } from '../../domain/types';
import { DAY_LABEL, PHASE_LABEL } from '../labels';
import { PHASE_TIP, TIP } from '../tips';
import Icon from './Icon';
import Ring from './Ring';
import { MiniTimeline } from './TimelineBar';

/** The leaf shows the date, so the text only needs the weekday. */
const day = (d: ISODate) => fmtDate(d, { weekday: 'short' });

/** The day at a glance, sets done (one piece of the ring each) and time left, the next exam, and where you are in the course. */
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
  const toLba = lba ? daysBetween(date, lba) : 0;
  const all = n > 0 && done === n;
  // on a day of the exam itself, that day and not its first one
  const on = days != null && days <= 0 && next;
  return (
    <section className="panel" aria-label="Today at a glance">
      <div className="panel-day">
        <Ring value={n ? done / n : 0} size={92} width={9} parts={n <= 12 ? n : 1}>
          {all ? (
            <Icon name="check" />
          ) : !n ? (
            <b className="mut">–</b>
          ) : (
            <b>
              {done}
              <small>/{n}</small>
            </b>
          )}
        </Ring>
        <div className="panel-text">
          <span className="panel-k" data-tip={TIP.timeLeft}>
            {all || !n ? 'Today' : 'Time left'}
          </span>
          <b className="panel-v">{all ? 'All done' : n ? fmtMinutes(left) : 'No sets'}</b>
          <small>
            {!n && phase === 'pt'
              ? 'exam day'
              : !n && phase === 'after'
                ? 'your time'
                : `${all ? `${n} ${n === 1 ? 'set' : 'sets'} · ` : n ? `of ${fmtMinutes(plan.minutesAvailable + (plan.catchUp ?? 0))} · ` : ''}${phase === 'lba' ? 'exam day' : DAY_LABEL[plan.dayType]}`}
          </small>
        </div>
      </div>
      <Link className="panel-part" to="/exams">
        {next && (
          <span className="leaf">
            <i>{fmtDate(on ? date : next.date, { month: 'short' })}</i>
            <b>{Number((on ? date : next.date).slice(8))}</b>
          </span>
        )}
        <span className="panel-text">
          <span className="panel-k" data-tip={TIP.nextExam}>
            {on ? 'Exam' : 'Next exam'}
          </span>
          <b className="panel-v">
            {days == null
              ? phase === 'after'
                ? 'All written'
                : 'None yet'
              : days <= 0
                ? 'Today'
                : days === 1
                  ? 'Tomorrow'
                  : `${days} days`}
          </b>
          <small>
            {on && next.endDate !== next.date
              ? `${next.name} · day ${daysBetween(next.date, date) + 1}/${daysBetween(next.date, next.endDate) + 1}`
              : next
                ? `${next.name} · ${day(next.date)}${next.endDate !== next.date ? ` – ${day(next.endDate)}` : ''}`
                : phase === 'after'
                  ? 'Add your scores'
                  : 'Add your exams'}
          </small>
        </span>
      </Link>
      <div className="panel-part">
        <div className="panel-text">
          <span className="panel-k" data-tip={TIP.phase}>
            Phase
          </span>
          <span className="panel-row">
            <b className="panel-v">
              <span data-tip={PHASE_TIP[phase]}>{PHASE_LABEL[phase]}</span>
            </b>
            {toLba > 0 && (
              <small>
                {toLba} day{toLba === 1 ? '' : 's'} to the LBA
              </small>
            )}
          </span>
          <MiniTimeline state={state} />
        </div>
      </div>
    </section>
  );
}
