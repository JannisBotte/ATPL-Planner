import { Link } from 'react-router-dom';
import Hero from '../components/Hero';
import Icon from '../components/Icon';
import { GROUPS, PAGES } from '../pages';

/** All pages with what each is for, grouped: behind "More" in the bar on tablets and phones. */
export default function More() {
  return (
    <main>
      <Hero>
        <h1>All pages</h1>
        <p className="lede">What each part of the planner is for.</p>
      </Hero>
      {GROUPS.map((g) => (
        <section key={g.id} aria-labelledby={`grp-${g.id}`}>
          <h2 id={`grp-${g.id}`} className="grp-title">
            {g.title}
          </h2>
          <nav className="menu" aria-label={g.title}>
            {PAGES.filter((p) => p.group === g.id).map((p) => (
              <Link key={p.to} to={p.to} className="card">
                <Icon name={p.icon} />
                <span>
                  <b>{p.label}</b>
                  <br />
                  <span className="sm mut">{p.what}</span>
                </span>
                <Icon name="right" />
              </Link>
            ))}
          </nav>
        </section>
      ))}
    </main>
  );
}
