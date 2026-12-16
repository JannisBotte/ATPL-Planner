import { useEffect } from 'react';
import { HashRouter, NavLink, Route, Routes } from 'react-router-dom';
import { MESSAGE_TYPE, isSyncPayload, type SyncMessage } from '../shared/schema';
import { useStore } from '../store/useStore';
import Calendar from './pages/Calendar';
import DayPage from './pages/DayPage';
import Exams from './pages/Exams';
import Guide from './pages/Guide';
import SettingsPage from './pages/Settings';
import Subjects from './pages/Subjects';
import Timetable from './pages/Timetable';
import Today from './pages/Today';

const LINKS: [string, string][] = [
  ['/', 'Today'],
  ['/calendar', 'Calendar'],
  ['/subjects', 'Subjects'],
  ['/exams', 'Exams'],
  ['/timetable', 'Timetable'],
  ['/settings', 'Settings'],
  ['/guide', 'Guide'],
];

/** Listens for data from the browser extension (see extension/src/planner.ts). */
function useExtensionBridge() {
  const apply = useStore((s) => s.applyExtension);
  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== window || ev.origin !== location.origin) return;
      const m = ev.data as SyncMessage;
      if (!m || m.type !== MESSAGE_TYPE || !Array.isArray(m.payloads)) return;
      for (const p of m.payloads) if (isSyncPayload(p)) apply(p);
      window.postMessage({ type: MESSAGE_TYPE + '/ack', count: m.payloads.length }, location.origin);
    };
    window.addEventListener('message', onMsg);
    // tell the extension the planner is ready to receive
    window.postMessage({ type: MESSAGE_TYPE + '/ready' }, location.origin);
    return () => window.removeEventListener('message', onMsg);
  }, [apply]);
}

export default function App() {
  useExtensionBridge();
  return (
    <HashRouter>
      <header className="top">
        <div className="bar">
          <NavLink className="brand" to="/">
            <span aria-hidden="true">✈</span> ATPL Planner
          </NavLink>
          <nav className="nav" aria-label="Pages">
            {LINKS.map(([to, l]) => (
              <NavLink key={to} to={to} end={to === '/'}>
                {l}
              </NavLink>
            ))}
          </nav>
        </div>
        <div className="hero" id="hero" />
      </header>
      <Routes>
        <Route path="/" element={<Today />} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/day/:date" element={<DayPage />} />
        <Route path="/subjects" element={<Subjects />} />
        <Route path="/exams" element={<Exams />} />
        <Route path="/timetable" element={<Timetable />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/guide" element={<Guide />} />
      </Routes>
    </HashRouter>
  );
}
