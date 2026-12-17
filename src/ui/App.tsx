import { lazy, Suspense, useEffect } from 'react';
import { HashRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { MESSAGE_TYPE, isSyncPayload, type SyncMessage } from '../shared/schema';
import { usePending, useStore } from '../store/useStore';
import { today } from '../domain/dates';
import Icon from './components/Icon';
import { DAILY, isSetupPage } from './pages';
import { useCalendarRefresh } from './calendar';
import SyncBadge from './components/SyncBadge';
import Logo from './components/Logo';
import ThemeToggle from './components/ThemeToggle';
import SyncPrompt from './components/SyncPrompt';
import { startAutoSync } from '../sync/autoSync';
import UpdateBar from './components/UpdateBar';
import { BUILD, builtLabel, useExtensionInfo } from './version';
import Today from './pages/Today';

// every page but Today loads when it is first opened, so the app starts sooner
const Calendar = lazy(() => import('./pages/Calendar'));
const Counts = lazy(() => import('./pages/Counts'));
const DayPage = lazy(() => import('./pages/DayPage'));
const Exams = lazy(() => import('./pages/Exams'));
const Guide = lazy(() => import('./pages/Guide'));
const AddResult = lazy(() => import('./pages/AddResult'));
const History = lazy(() => import('./pages/History'));
const Setup = lazy(() => import('./pages/Setup'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const Subjects = lazy(() => import('./pages/Subjects'));
const Timetable = lazy(() => import('./pages/Timetable'));

/** The pages one tap away from Today, loaded once the browser is idle so switching feels instant. */
function usePreload() {
  useEffect(() => {
    const go = () => {
      void import('./pages/Calendar');
      void import('./pages/History');
      void import('./pages/AddResult');
      void import('./pages/Subjects');
    };
    const w = window as Window & { requestIdleCallback?: (f: () => void) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(go);
    else setTimeout(go, 1500);
  }, []);
}

/** "Setup": everything you set once, apart from daily use; active on each of its pages. */
function SetupLink({ className }: { className?: string }) {
  const { pathname } = useLocation();
  return (
    <NavLink
      to="/setup"
      className={() => `${className ?? ''}${isSetupPage(pathname) ? ' active' : ''}`}
      title="Timetable, exams, question counts, settings"
    >
      <Icon name="setup" />
      <span>Setup</span>
    </NavLink>
  );
}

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

/**
 * Keeps today's plan in step with the data: after every saved change (shortly, so typing in a field
 * does not plan on each key), when a new day starts while the app is open, and when it comes back to the front.
 */
function useLivePlan() {
  const updatedAt = useStore((s) => s.updatedAt);
  const refresh = useStore((s) => s.refreshToday);
  useEffect(() => {
    const id = setTimeout(refresh, 250);
    return () => clearTimeout(id);
  }, [updatedAt, refresh]);
  useEffect(() => {
    let day = today();
    const check = () => {
      if (document.visibilityState === 'hidden') return;
      day = today();
      refresh();
    };
    const id = setInterval(() => today() !== day && check(), 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, [refresh]);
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
  useLivePlan();
  usePreload();
  useEffect(() => startAutoSync(), []);
  return (
    <HashRouter>
      <header className="appbar">
        <div className="bar">
          <NavLink className="brand" to="/">
            <Logo />
            <span className="name">ATPL Planner</span>
          </NavLink>
          <nav className="nav" aria-label="Pages">
            {DAILY().map((p) => (
              <NavLink key={p.to} to={p.to} end={p.to === '/'} title={p.what}>
                <Icon name={p.icon} />
                <span>{p.label}</span>
              </NavLink>
            ))}
            <SetupLink className="setup-link" />
          </nav>
          <SyncBadge />
          <ThemeToggle />
          <NavLink className="help btn ghost" to="/guide" aria-label="Guide">
            <Icon name="guide" />
          </NavLink>
        </div>
      </header>
      <UpdateBar />
      <SyncPrompt />
      <Suspense fallback={<main className="page-loading" aria-busy="true" />}>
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
          <Route path="/setup" element={<Setup />} />
          <Route path="/more" element={<Navigate to="/setup" replace />} />
        </Routes>
      </Suspense>
      <Footer />
      <nav className="tabbar" aria-label="Pages">
        {DAILY().map((p) => (
          <NavLink key={p.to} to={p.to} end={p.to === '/'}>
            <Icon name={p.icon} />
            {p.label}
          </NavLink>
        ))}
        <SetupLink />
      </nav>
    </HashRouter>
  );
}
