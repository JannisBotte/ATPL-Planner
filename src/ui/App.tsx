import { lazy, Suspense, useEffect, useRef, useSyncExternalStore, type ReactNode, useState } from 'react';
import { HashRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useTopOfPage } from './hooks';
import { useChoices, useFolds, useMark } from './motion';
import { readLadder, mergeLadders, sameLadder } from '../shared/ladder';
import { MESSAGE_TYPE, QUESTIONS_TYPE, isSyncPayload, type QuestionsMessage, type SyncMessage } from '../shared/schema';
import { useQuestions } from '../sync/questions';
import { bookmarkName } from '../engine/bookmarks';
import { openQuestions } from '../engine/openQuestions';
import { followOtherTabs, usePending, useStore } from '../store/useStore';
import { today } from '../domain/dates';
import Icon from './components/Icon';
import { DAILY, isSetupPage } from './pages';
import { useCalendarRefresh } from './calendar';
import StreakChip from './components/StreakChip';
import SyncBadge from './components/SyncBadge';
import AccountChip from './components/AccountChip';
import Welcome from './components/Welcome';
import WhatsNew from './components/WhatsNew';
import { openNews } from './news';
import { accountsAvailable } from '../sync/firebaseConfig';
import Logo from './components/Logo';
import ThemeToggle from './components/ThemeToggle';
import { assistantAvailable } from '../assistant/address';
import { openAssistant, useAssistant } from './assistant';
import Search from './components/Search';
import Tooltip from './components/Tooltip';
import SyncPrompt from './components/SyncPrompt';
import { startAccountIfUsed } from '../sync/accountSession';
import { startAutoSync } from '../sync/autoSync';
import { startLink } from './link';
import GagScreen from './components/GagScreen';
import UndoToast from './components/UndoToast';
import UpdateBar from './components/UpdateBar';
import MoveNote from './components/MoveNote';
import TimerNudge from './components/TimerNudge';
import TimerPill from './components/TimerPill';
import { BUILD, builtLabel, useExtensionInfo } from './version';
import Today from './pages/Today';

/**
 * A page's script; if it cannot be loaded (the app was updated while this tab was open and its old files
 * are gone), the page reloads once to get the new version.
 */
function page<T>(p: Promise<T>): Promise<T> {
  return p.then(
    (m) => {
      sessionStorage.removeItem('atplPlanner.reloaded');
      return m;
    },
    (e) => {
      if (sessionStorage.getItem('atplPlanner.reloaded')) throw e;
      sessionStorage.setItem('atplPlanner.reloaded', '1');
      location.reload();
      return new Promise<T>(() => {});
    },
  );
}

// every page but Today loads when it is first opened, so the app starts sooner
const Assistant = lazy(() => page(import('./components/Assistant')));
const Calendar = lazy(() => page(import('./pages/Calendar')));
const Counts = lazy(() => page(import('./pages/Counts')));
const DayPage = lazy(() => page(import('./pages/DayPage')));
const Exams = lazy(() => page(import('./pages/Exams')));
const Guide = lazy(() => page(import('./pages/Guide')));
const AddResult = lazy(() => page(import('./pages/AddResult')));
const History = lazy(() => page(import('./pages/History')));
const Logbook = lazy(() => page(import('./pages/Logbook')));
const Setup = lazy(() => page(import('./pages/Setup')));
const Practise = lazy(() => page(import('./pages/Practise')));
const SettingsPage = lazy(() => page(import('./pages/Settings')));
const Sheet = lazy(() => page(import('./pages/Sheet')));
const Subjects = lazy(() => page(import('./pages/Subjects')));
const Timetable = lazy(() => page(import('./pages/Timetable')));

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

/** Every page you open starts at its top. */
function TopOfPage() {
  useTopOfPage();
  return null;
}

/** The bar of pages, a soft mark behind the one you are on. */
function PageBar({ className, children }: { className: string; children: ReactNode }) {
  const bar = useRef<HTMLElement>(null);
  useMark(bar, useLocation().pathname);
  return (
    <nav ref={bar} className={className} aria-label="Pages">
      {children}
    </nav>
  );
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
    // the extension's counts per question, the account's, and your names for the bookmark categories
    let hasScript = false;
    let told = false;
    const tell = () => {
      if (!hasScript) return;
      told = true;
      const { settings } = useStore.getState();
      const msg: QuestionsMessage = {
        type: QUESTIONS_TYPE,
        from: 'planner',
        questions: useQuestions.getState().ladder,
        names: { later: bookmarkName(settings, 'later'), last: bookmarkName(settings, 'last') },
        auto: settings.autoBookmark === true,
      };
      window.postMessage(msg, location.origin);
    };
    const unsubQuestions = useQuestions.subscribe(tell);
    const unsubSettings = useStore.subscribe((s, p) => {
      if (s.settings.bookmarks !== p.settings.bookmarks || s.settings.autoBookmark !== p.settings.autoBookmark) tell();
    });
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== window || ev.origin !== location.origin) return;
      if (ev.data?.type === MESSAGE_TYPE + '/hello' && typeof ev.data.version === 'string') {
        setExt(ev.data.version.slice(0, 20), ev.data.checked, ev.data.safari === true, ev.data.linked);
        // the Home Screen app cannot see the script: the account tells it that Safari has it
        const s = useStore.getState();
        if (ev.data.safari === true && !s.settings.safariScript) s.updateSettings({ safariScript: true });
      }
      if (ev.data?.type === QUESTIONS_TYPE && ev.data.from === 'extension') {
        const theirs = readLadder((ev.data as QuestionsMessage).questions);
        hasScript = true;
        const known = useQuestions.getState().ladder;
        useQuestions.getState().add(theirs);
        // the subscription below answers when this was news; otherwise only when the extension lacks something
        if (sameLadder(known, useQuestions.getState().ladder) && !(told && sameLadder(theirs, mergeLadders(theirs, known)))) tell();
      }
      const m = ev.data as SyncMessage;
      if (!m || m.type !== MESSAGE_TYPE || !Array.isArray(m.payloads)) return;
      for (const p of m.payloads) if (isSyncPayload(p)) apply(p);
      window.postMessage({ type: MESSAGE_TYPE + '/ack', count: m.payloads.length }, location.origin);
    };
    window.addEventListener('message', onMsg);
    // tell the extension the planner is ready to receive
    window.postMessage({ type: MESSAGE_TYPE + '/ready' }, location.origin);
    return () => {
      window.removeEventListener('message', onMsg);
      unsubQuestions();
      unsubSettings();
    };
  }, [apply, setExt]);
}

/**
 * Keeps today's plan in step with the data: after every saved change (shortly, so typing in a field
 * does not plan on each key), when a new day starts while the app is open, and when it comes back to the front.
 */
function useLivePlan() {
  const updatedAt = useStore((s) => s.updatedAt);
  const refresh = useStore((s) => s.refreshToday);
  const open = useStore((s) => s.openQuestions);
  useEffect(() => {
    const id = setTimeout(refresh, 250);
    return () => clearTimeout(id);
  }, [updatedAt, open, refresh]);
  // the count per question, as far as the plan needs it: worked out here on each device, so no change to pass on
  const ladder = useQuestions((s) => s.ladder);
  const [now, setNow] = useState(today);
  useEffect(() => {
    const next = openQuestions(ladder, now);
    if (JSON.stringify(next) !== JSON.stringify(useStore.getState().openQuestions ?? {})) useStore.setState({ openQuestions: next });
  }, [ladder, now, open]);
  useEffect(() => {
    let day = today();
    const check = () => {
      if (document.visibilityState === 'hidden') return;
      day = today();
      setNow(day);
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

const onLine = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};

/** Shown while there is no network: the planner keeps working, sync catches up later. */
function OfflineChip() {
  const online = useSyncExternalStore(onLine, () => navigator.onLine);
  if (online) return null;
  return (
    <span className="offline-chip" title="No network: everything works and is saved on this device; sync catches up once you are online.">
      Offline
    </span>
  );
}

/** The version you are using, on every page. */
function Footer() {
  const ext = useExtensionInfo((s) => s.version);
  const safari = useExtensionInfo((s) => s.safari);
  return (
    <footer className="foot">
      ATPL Planner {builtLabel(BUILD)}
      {ext && ` · ${safari ? 'Safari script' : 'extension'} ${ext}`}
      {' · '}
      <button type="button" className="link" onClick={openNews}>
        What’s new
      </button>
    </footer>
  );
}

export default function App() {
  const asking = useAssistant((s) => s.open);
  useExtensionBridge();
  useCalendarRefresh();
  useLivePlan();
  useFolds();
  useChoices();
  usePreload();
  useEffect(() => startAutoSync(), []);
  useEffect(() => startLink(), []);
  useEffect(() => followOtherTabs(), []);
  useEffect(() => startAccountIfUsed(), []);
  // a renewed push subscription goes to the gist, so reminders keep arriving
  useEffect(() => {
    const id = setTimeout(() => void import('./push').then((m) => m.refreshSubscription()).catch(() => {}), 8000);
    return () => clearTimeout(id);
  }, []);
  return (
    <HashRouter>
      <header className="appbar">
        <div className="bar">
          <NavLink className="brand" to="/">
            <Logo />
            <span className="name">ATPL Planner</span>
          </NavLink>
          <PageBar className="nav">
            {DAILY().map((p) => (
              <NavLink key={p.to} to={p.to} end={p.to === '/'} title={p.what}>
                <Icon name={p.icon} />
                <span>{p.label}</span>
              </NavLink>
            ))}
            <SetupLink className="setup-link" />
          </PageBar>
          <OfflineChip />
          <StreakChip />
          {accountsAvailable() ? <AccountChip /> : <SyncBadge />}
          <ThemeToggle />
          <Search />
          {assistantAvailable() ? (
            <button
              type="button"
              className="ghost theme-toggle"
              onClick={() => openAssistant()}
              aria-label="Ask the planner"
              title="Ask the planner"
            >
              <Icon name="chat" />
            </button>
          ) : (
            <NavLink className="help btn ghost" to="/guide" aria-label="Guide">
              <Icon name="guide" />
            </NavLink>
          )}
        </div>
      </header>
      <UpdateBar />
      <MoveNote />
      <TimerNudge />
      <TimerPill />
      <UndoToast />
      <GagScreen />
      <SyncPrompt />
      <Welcome />
      <WhatsNew />
      <TopOfPage />
      <Suspense
        fallback={
          <main className="page-loading" aria-busy="true" aria-label="Loading">
            <i className="sk-title" />
            <i className="sk-panel" />
            <i />
            <i />
          </main>
        }
      >
        <Routes>
          <Route path="/" element={<Today />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/day/:date" element={<DayPage />} />
          <Route path="/subjects" element={<Subjects />} />
          <Route path="/history" element={<History />} />
          <Route path="/logbook" element={<Logbook />} />
          <Route path="/add" element={<AddResult />} />
          <Route path="/practise" element={<Practise />} />
          <Route path="/exams" element={<Exams />} />
          <Route path="/timetable" element={<Timetable />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/guide" element={<Guide />} />
          <Route path="/sheet" element={<Sheet />} />
          <Route path="/counts" element={<Counts />} />
          <Route path="/setup" element={<Setup />} />
          <Route path="/more" element={<Navigate to="/setup" replace />} />
          <Route path="/progress" element={<Navigate to="/subjects" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      {asking && (
        <Suspense>
          <Assistant />
        </Suspense>
      )}
      <Footer />
      <Tooltip />
      <PageBar className="tabbar">
        {DAILY().map((p) => (
          <NavLink key={p.to} to={p.to} end={p.to === '/'}>
            <Icon name={p.icon} />
            {p.label}
          </NavLink>
        ))}
        <SetupLink />
      </PageBar>
    </HashRouter>
  );
}
