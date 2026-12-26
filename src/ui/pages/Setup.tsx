import { Link } from 'react-router-dom';
import { fmtDate, fmtMinutes, today } from '../../domain/dates';
import { SUBJECTS } from '../../domain/syllabus';
import { subjectTotalOf } from '../../engine/model';
import { lbaPeriods, ptBlocks } from '../../engine/phases';
import Hero from '../components/Hero';
import Icon from '../components/Icon';
import { usePlanner } from '../hooks';
import { pageOf, PAGES } from '../pages';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/**
 * Everything you set once (or now and then), apart from daily use: each page with a line on where it
 * stands, so it is clear what is set up and what is still missing.
 */
export default function Setup() {
  const s = usePlanner();
  const lessons = s.timetable.filter((e) => e.kind === 'class').length;
  const withTopics = s.timetable.filter((e) => e.kind === 'class' && e.topics?.length).length;
  const pts = ptBlocks(s).length;
  const periods = lbaPeriods(s);
  const lba = periods.find((x) => x.to >= today()) ?? periods.at(-1);
  const counted = (b: 'atplq' | 'freetas') => SUBJECTS.filter((x) => subjectTotalOf(s, x.code, b).source !== 'estimate').length;
  const status: Record<string, { text: string; ok: boolean }> = {
    '/settings': {
      text: `${s.settings.name ? `${s.settings.name}, ` : ''}${fmtMinutes(s.settings.dayProfiles.school)} on school days, ${fmtMinutes(s.settings.dayProfiles.off)} on days off`,
      ok: !!s.settings.name,
    },
    '/timetable': {
      text: lessons
        ? `${plural(lessons, 'lesson')}${s.settings.calendarUrl ? ', calendar link updates by itself' : ''}; topics set for ${withTopics}`
        : 'No lessons yet: import your school calendar',
      ok: lessons > 0,
    },
    '/exams': {
      text:
        pts || lba ? `${plural(pts, 'progress test')}${lba ? `, LBA from ${fmtDate(lba.from)}` : ', no LBA dates yet'}` : 'No exams yet',
      ok: pts > 0 || !!lba,
    },
    '/counts': {
      text: `ATPLQ ${counted('atplq')} of ${SUBJECTS.length} subjects, FreeTAS ${counted('freetas')} of ${SUBJECTS.length}`,
      ok: counted('atplq') + counted('freetas') > 0,
    },
  };
  const order = ['/settings', '/timetable', '/exams', '/counts'];
  return (
    <main>
      <Hero icon="setup">
        <h1>Setup</h1>
        <p className="lede">What you set once, or now and then.</p>
      </Hero>
      <nav className="menu" aria-label="Setup">
        {order.map((to) => {
          const p = pageOf(to)!;
          const st = status[to];
          return (
            <Link key={to} to={to} className="card">
              <Icon name={p.icon} />
              <span>
                <b>{p.label}</b>
                <br />
                <span className="sm mut menu-what">{p.what}</span>
                <span className={`sm ${st.ok ? 'ok-text' : 'warn-text'}`}>
                  <Icon name={st.ok ? 'check' : 'alert'} className="icon inline" /> {st.text}
                </span>
              </span>
              <Icon name="right" />
            </Link>
          );
        })}
      </nav>
      <h2 className="grp-title">Help</h2>
      <nav className="menu" aria-label="Help">
        {PAGES.filter((p) => p.group === 'Help').map((p) => (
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
    </main>
  );
}
