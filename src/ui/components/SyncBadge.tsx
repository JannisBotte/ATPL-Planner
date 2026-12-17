import { useEffect, useState } from 'react';
import { syncNow, useSyncStatus } from '../../sync/autoSync';
import { ago } from '../time';
import Icon from './Icon';

/** Sync state in the app bar; tap to sync now. Hidden while sync is off. */
export default function SyncBadge() {
  const { state, at, message } = useSyncStatus();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  if (state === 'off') return null;
  const text =
    state === 'syncing'
      ? 'Syncing…'
      : state === 'offline'
        ? 'Offline'
        : state === 'error'
          ? 'Sync problem'
          : at
            ? `Synced ${ago(at)}`
            : 'Synced';
  return (
    <button
      type="button"
      className={`sync-badge ghost ${state}`}
      onClick={() => void syncNow()}
      title={message ?? `${text}. Tap to sync now.`}
      aria-label={`${text}. Sync now`}
    >
      <Icon name="cloud" />
      <span className="dot" aria-hidden="true" />
      <span className="txt">{text}</span>
    </button>
  );
}
