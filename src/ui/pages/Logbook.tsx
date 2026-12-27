import { today } from '../../domain/dates';
import { planDay } from '../../engine/planner';
import Hero from '../components/Hero';
import MomentumDetails from '../components/MomentumDetails';
import NewBadges from '../components/NewBadges';
import { usePlanner } from '../hooks';

/** What your studying has added up to: flights, rank, the last weeks and badges. Away from Today, so that one is for the sets. */
export default function Logbook() {
  const s = usePlanner();
  const t = today();
  return (
    <main>
      <Hero back={{ to: '/', label: 'Today' }}>
        <h1>Logbook</h1>
        <p className="lede">Every study day is a flight towards your exam.</p>
      </Hero>
      <NewBadges />
      <MomentumDetails plan={s.plans[t] ?? planDay(t, s, [], t)} date={t} />
    </main>
  );
}
