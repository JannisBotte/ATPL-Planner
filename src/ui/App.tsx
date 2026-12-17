import { useEffect } from 'react';
import { HashRouter, NavLink, Route, Routes } from 'react-router-dom';
import { MESSAGE_TYPE, isSyncPayload, type SyncMessage } from '../shared/schema';
import { usePending } from '../store/useStore';
import Icon from './components/Icon';
import { PAGES } from './pages';
import { useCalendarRefresh } from './calendar';
import SyncBadge from './components/SyncBadge';
import SyncPrompt from './components/SyncPrompt';
import { startAutoSync } from '../sync/autoSync';
import UpdateBar from './components/UpdateBar';
import { BUILD, builtLabel, useExtensionInfo } from './version';
import Calendar from './pages/Calendar';
import Counts from './pages/Counts';
import DayPage from './pages/DayPage';
import Exams from './pages/Exams';
import Guide from './pages/Guide';
import AddResult from './pages/AddResult';
import History from './pages/History';
import More from './pages/More';
import SettingsPage from './pages/Settings';
import Subjects from './pages/Subjects';
import Timetable from './pages/Timetable';
import Today from './pages/Today';

/** On phones: four main pages and "More" for the rest. */
const TABS = PAGES.filter((p) => ['/', '/calendar', '/subjects', '/history'].includes(p.to));

/** Listens for data from the browser extension (see extension/src/planner.ts); it waits for confirmation in SyncPrompt. */
function useExtensionBridge() {
  const apply = usePending((s) => s.add);
  const setExt = useExtensionInfo((s) => s.set);
  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== window || ev.origin !== location.origin) return;
      if (ev.data?.type === MESSAGE_TYPE + '/hello' && typeof ev.data.version === 'string')
        setExt(ev.data.version.slice(0, 20), ev.data.checked);
      const m = ev.data as SyncMessage;
      if (!m || m.type !== MESSAGE_TYPE || !Array.isArray(m.payloads)) return;
      for (const p of m.payloads) if (isSyncPayload(p)) apply(p);
      window.postMessage({ type: MESSAGE_TYPE + '/ack', count: m.payloads.length }, location.origin);
    };
    window.addEventListener('message', onMsg);
    // tell the extension the planner is ready to receive
    window.postMessage({ type: MESSAGE_TYPE + '/ready' }, location.origin);
    return () => window.removeEventListener('message', onMsg);
  }, [apply, setExt]);
}

/** The version you are using, on every page. */
function Footer() {
  const ext = useExtensionInfo((s) => s.version);
  return (
    <footer className="foot">
      ATPL Planner {builtLabel(BUILD)}
      {ext && ` · extension ${ext}`}
    </footer>
  );
}

export default function App() {
  useExtensionBridge();
  useCalendarRefresh();
  useEffect(() => startAutoSync(), []);
  return (
    <HashRouter>
      <header className="appbar">
        <div className="bar">
          <NavLink className="brand" to="/">
            <span className="logo">
              <Icon name="plane" />
            </span>
            <span className="name">ATPL Planner</span>
          </NavLink>
          <nav className="nav" aria-label="Pages">
            {PAGES.filter((p) => !p.menuOnly).map((p) => (
              <NavLink key={p.to} to={p.to} end={p.to === '/'} className={p.main ? 'main' : 'extra'} title={p.what}>
                <Icon name={p.icon} />
                <span>{p.label}</span>
              </NavLink>
            ))}
            <NavLink to="/more" className="more-link" title="All pages and what each is for">
              <Icon name="more" />
              <span>More</span>
            </NavLink>
          </nav>
          <SyncBadge />
          <NavLink className="help btn ghost" to="/guide" aria-label="Guide">
            <Icon name="guide" />
          </NavLink>
        </div>
      </header>
      <UpdateBar />
      <SyncPrompt />
      <Routes>
        <Route path="/" element={<Today />} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/day/:date" element={<DayPage />} />
        <Route path="/subjects" element={<Subjects />} />
        <Route path="/history" element={<History />} />
        <Route path="/add" element={<AddResult />} />
        <Route path="/exams" element={<Exams />} />
        <Route path="/timetable" element={<Timetable />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/guide" element={<Guide />} />
        <Route path="/counts" element={<Counts />} />
        <Route path="/more" element={<More />} />
      </Routes>
      <Footer />
      <nav className="tabbar" aria-label="Pages">
        {TABS.map((p) => (
          <NavLink key={p.to} to={p.to} end={p.to === '/'}>
            <Icon name={p.icon} />
            {p.label}
          </NavLink>
        ))}
        <NavLink to="/more">
          <Icon name="more" />
          More
        </NavLink>
      </nav>
    </HashRouter>
  );
}
