import { Link } from 'react-router-dom';
import Hero from '../components/Hero';
import Icon, { type IconName } from '../components/Icon';

const ITEMS: [string, IconName, string, string][] = [
  ['/history', 'history', 'History', 'Every result with time, topic and score'],
  ['/exams', 'exams', 'Exams', 'Progress tests and LBA exam days'],
  ['/settings', 'settings', 'Settings', 'Study time, ATPLQ filters, sync between devices, backup'],
  ['/guide', 'guide', 'Guide', 'How the planner works, step by step'],
];

/** The menu behind "More" in the tab bar on phones. */
export default function More() {
  return (
    <main>
      <Hero>
        <h1>More</h1>
      </Hero>
      <nav className="menu" aria-label="More pages">
        {ITEMS.map(([to, icon, title, text]) => (
          <Link key={to} to={to} className="card">
            <Icon name={icon} />
            <span>
              <b>{title}</b>
              <br />
              <span className="sm mut">{text}</span>
            </span>
            <Icon name="right" />
          </Link>
        ))}
      </nav>
    </main>
  );
}
