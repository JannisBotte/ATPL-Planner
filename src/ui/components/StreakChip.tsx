import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { today } from '../../domain/dates';
import { journey } from '../../engine/journey';
import { currentRun, studyChain } from '../../engine/momentum';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';
import { PLANE } from './plane';

/** The run of study days, on every page beside the account: an aircraft that is in the air once today counts. */
export default function StreakChip() {
  const s = usePlanner();
  const date = today();
  const on = s.settings.motivation?.game !== false && s.logs.length > 0;
  const { run, kind } = useMemo(
    () =>
      on ? { run: currentRun(s, date), kind: studyChain(s, date, 1)[0].find((d) => d.date === date)?.kind } : { run: 0, kind: undefined },
    [on, s, date],
  );
  // on every page: the flights the logbook keeps for good, so a later change of the plan takes none away
  const add = useStore((x) => x.addToLogbook);
  useEffect(() => {
    if (!on) return;
    const id = setTimeout(() => {
      const flights = journey(s, date).keep;
      if (Object.keys(flights).length > 0) add({ flights });
    }, 400);
    return () => clearTimeout(id);
  }, [on, s, date, add]);
  if (!on) return null;
  const days = `${run} ${run === 1 ? 'day' : 'days'} in a row`;
  const what = !run ? 'One set starts a new run' : kind === 'open' ? `${days}. A set today keeps it.` : days;
  return (
    <Link className={`streak-chip${kind === 'study' ? ' up' : ''}`} to="/logbook" aria-label={`Logbook. ${what}`} title={what}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={PLANE} />
      </svg>
      <b>{run}</b>
    </Link>
  );
}
