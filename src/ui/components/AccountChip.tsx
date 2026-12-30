import { goToPart } from '../scroll';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../../store/useStore';
import { useAccount } from '../../sync/accountSession';
import { syncNow, useSyncStatus } from '../../sync/autoSync';
import { accountsAvailable } from '../../sync/firebaseConfig';
import { shownName, signOutHere, useAccountRun } from '../account';
import { ago } from '../time';
import { openNews } from '../news';
import { openSignIn, openTour } from '../welcome';
import Icon from './Icon';
import SyncBadge from './SyncBadge';

/** Who is signed in, in the app bar: a round badge with the nickname's first letter, and a menu. */
export default function AccountChip() {
  const user = useAccount((s) => s.user);
  const nick = useStore((s) => s.settings.name);
  const status = useSyncStatus();
  const { run, err, busy } = useAccountRun();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      box.current?.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  if (!accountsAvailable()) return null;

  if (user === null)
    return (
      <>
        <SyncBadge />
        <button type="button" className="account-chip out" onClick={openSignIn} title="Sign in to keep your planner on all your devices">
          <Icon name="user" />
          <span className="txt">Sign in</span>
        </button>
      </>
    );
  // signed in on this device, SDK not loaded yet: the badge from what is known
  const name = shownName(nick, user?.email);
  const sync =
    status.state === 'syncing'
      ? 'Syncing…'
      : status.state === 'offline'
        ? 'Offline: sync catches up later'
        : status.state === 'error'
          ? (status.message ?? 'Sync problem')
          : status.at
            ? `Synced ${ago(status.at)}`
            : 'Synced';
  const close = () => setOpen(false);
  return (
    <div className="account-menu-wrap" ref={box}>
      <button
        type="button"
        className={`account-chip in ${status.state}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        title={`${name} · ${sync}`}
        aria-label={`Account: ${name}. ${sync}`}
      >
        <span className="avatar" aria-hidden="true">
          {name.slice(0, 1).toUpperCase()}
        </span>
        <span className="dot" aria-hidden="true" />
      </button>
      {open && (
        <div className="account-menu card">
          <div className="who">
            <span className="avatar big" aria-hidden="true">
              {name.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <b>{name}</b>
              {user?.email && <div className="sm mut">{user.email}</div>}
            </div>
          </div>
          <p className={`sm sync-line ${status.state}`}>
            <Icon name="cloud" /> {sync}
          </p>
          <button type="button" onClick={() => void syncNow()}>
            <Icon name="refresh" /> Sync now
          </button>
          <Link
            to="/settings"

            className="btn"
            onClick={() => {
              close();
              setTimeout(() => goToPart('set-account'), 300);
            }}
          >
            <Icon name="user" /> Account and nickname
          </Link>
          <button type="button" onClick={() => (close(), openTour())}>
            <Icon name="info" /> How the planner works
          </button>
          <button type="button" onClick={() => (close(), openNews())}>
            <Icon name="bell" /> What’s new
          </button>
          <Link to="/guide" className="btn" onClick={close}>
            <Icon name="guide" /> Guide
          </Link>
          <button type="button" disabled={busy} onClick={() => void run(signOutHere)}>
            <Icon name="right" /> Sign out
          </button>
          {err && (
            <p className="sm bad" role="alert">
              {err}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
