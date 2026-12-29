import { lazy, Suspense, useEffect, useRef } from 'react';
import { FLEET, reachOf } from '../../engine/fleet';
import { rankOf } from '../../engine/momentum';
import { usePlanner } from '../hooks';
import Epaulette from './Epaulette';
import { useFreshBadges } from './NewBadges';

const FlightScene = lazy(() => import('./FlightScene'));
const n = (x: number) => x.toLocaleString('en-GB');

/** A new rank, once: the shoulder board changes, and the aircraft it brings flies in. */
export default function Promotion() {
  const { fresh, gotIt } = useFreshBadges();
  const ranks = fresh.filter((b) => b.kind === 'rank');
  return ranks.length ? <Moment onDone={() => gotIt(ranks)} /> : null;
}

function Moment({ onDone }: { onDone: () => void }) {
  const rank = rankOf(usePlanner());
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal();
  }, []);
  const news = FLEET.filter((x) => x.rank === rank.level).sort((a, b) => b.range - a.range);
  const far = news[0];
  return (
    <dialog ref={box} className="promo" aria-labelledby="promo-h" onClose={onDone}>
      {far && (
        <div className="fly-sky day" aria-hidden="true">
          <Suspense fallback={null}>
            <FlightScene type={far} sky="day" />
          </Suspense>
          <span className="fly-type">{far.name}</span>
        </div>
      )}
      <div className="promo-text">
        <span className="promo-boards" aria-hidden="true">
          <span>
            <Epaulette level={Math.max(1, rank.level - 1)} />
          </span>
          <span>
            <Epaulette level={rank.level} />
          </span>
        </span>
        <h2 id="promo-h">
          <small>New rank</small>
          {rank.name}
        </h2>
        <p>
          {n(rank.questions)} questions answered. Well flown.
          {far && (
            <>
              {' '}
              From now on you fly the <b>{news.map((x) => x.name).join(' and the ')}</b>, up to {n(reachOf(rank.level))} NM.
            </>
          )}
        </p>
        <button type="button" className="pri" autoFocus onClick={() => box.current?.close()}>
          On we go
        </button>
      </div>
    </dialog>
  );
}
