import { useEffect, useMemo } from 'react';
import { addDays, today } from '../../domain/dates';
import { badges, rankOf, type Badge } from '../../engine/momentum';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';
import Epaulette from './Epaulette';
import Icon from './Icon';

/** Badges reached since you last looked. Older ones (and all of them the first time) count as seen. */
export function useFreshBadges() {
  const s = usePlanner();
  const m = s.settings.motivation;
  const setMotivation = useStore((x) => x.setMotivation);
  const t = today();
  const on = m?.game !== false;
  const all = useMemo(() => (on ? badges(s, t) : []), [s, t, on]);
  const seen = m?.seen;
  // the first time, and for badges from long ago: no announcement, only marked as seen
  const stale = useMemo(
    () => (seen ? all.filter((b) => !seen.includes(b.id) && b.date < addDays(t, -7)).map((b) => b.id) : all.map((b) => b.id)),
    [all, seen, t],
  );
  useEffect(() => {
    if (!on || (seen && !stale.length)) return;
    setMotivation({ seen: [...(seen ?? []), ...stale] });
  }, [on, seen, stale, setMotivation]);
  const fresh = on && seen ? all.filter((b) => !seen.includes(b.id) && !stale.includes(b.id)) : [];
  return { fresh, gotIt: (some: Badge[] = fresh) => setMotivation({ seen: [...(seen ?? []), ...some.map((b) => b.id)] }) };
}

/** What is new, said once at the top of the Logbook. */
export default function NewBadges() {
  const s = usePlanner();
  const { fresh, gotIt } = useFreshBadges();
  if (!fresh.length) return null;
  const rank = [...fresh].reverse().find((b) => b.kind === 'rank');
  const next = rank ? rankOf(s).next : null;
  const others = fresh.filter((b) => b !== rank);
  return (
    <section className="callout new-badge" role="status">
      {rank ? (
        <Epaulette level={rankOf(s).level} />
      ) : (
        <span className="mo-badge-icon" aria-hidden="true">
          <Icon name="wings" />
        </span>
      )}
      <div>
        <p>
          {rank ? (
            <>
              <b>New rank: {rank.title}.</b> Well flown.
              {next && (
                <span className="mut">
                  {' '}
                  Next: {next.name} at {next.at.toLocaleString('en-GB')} questions.
                </span>
              )}
            </>
          ) : (
            <b>New badge{others.length > 1 ? 's' : ''}.</b>
          )}{' '}
          {others.map((b, i) => (
            <span key={b.id}>
              {i > 0 && ' · '}
              <span className="nw">{b.title}</span>
            </span>
          ))}
        </p>
      </div>
      <button type="button" className="ghost sm" onClick={() => gotIt()}>
        Nice
      </button>
    </section>
  );
}
