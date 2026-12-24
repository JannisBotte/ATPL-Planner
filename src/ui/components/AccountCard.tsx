import SetCard from './SetCard';
import { useEffect } from 'react';
import { useStore } from '../../store/useStore';
import { useAccount, startAccount } from '../../sync/accountSession';
import { syncNow, useSyncStatus } from '../../sync/autoSync';
import { accountsAvailable } from '../../sync/firebaseConfig';
import { signOutHere, useAccountRun } from '../account';
import { ago } from '../time';
import Icon from './Icon';
import SignInForm from './SignInForm';

/** Sign in, your nickname, the account's sync, sign out or delete the account. */
export default function AccountCard() {
  const session = useAccount();
  const status = useSyncStatus();
  const name = useStore((s) => s.settings.name);
  const update = useStore((s) => s.updateSettings);
  const { busy, note, err, run } = useAccountRun();

  // the card needs to know who is signed in: load accounts now
  useEffect(() => void startAccount(), []);
  if (!accountsAvailable()) return null;

  const user = session.user;
  const line =
    status.state === 'syncing'
      ? 'Syncing…'
      : status.state === 'error' || status.state === 'offline'
        ? status.message
        : status.at
          ? `Last synced ${ago(status.at)}.`
          : '';

  return (
    <SetCard id="set-account" title="Your account" className="account-card" now={user?.email ?? ''}>
      {user === undefined ? (
        <p className="sm mut">Loading…</p>
      ) : user ? (
        <>
          <p className={`sync-line ${status.state}`} role="status">
            <Icon name="cloud" /> <b>Signed in as {user.email ?? 'you'}.</b> {line}
          </p>
          <label className="f nick">
            Nickname
            <input
              value={name}
              maxLength={30}
              placeholder="What the planner calls you"
              onChange={(e) => update({ name: e.target.value })}
            />
          </label>
          <p className="sm mut" style={{ maxWidth: '75ch' }}>
            Your plan, results, exams, timetable and settings are kept in your account and are the same on every device where you sign in.
            Only you can see them.
          </p>
          <div className="row">
            <button className="pri" disabled={busy || status.state === 'syncing'} onClick={() => void syncNow()}>
              Sync now
            </button>
            <button disabled={busy} onClick={() => void run(signOutHere)}>
              Sign out
            </button>
            <button
              className="danger"
              disabled={busy}
              onClick={() => {
                if (
                  !confirm(
                    'Delete your account and all planner data in it? This cannot be undone. Your data stays in this browser only until you remove it under Backup.',
                  )
                )
                  return;
                void run(async (a) => {
                  await a.deleteAccount();
                  return 'Your account and its data were deleted.';
                });
              }}
            >
              Delete account
            </button>
          </div>
          {err && (
            <p className="sm bad" role="alert">
              {err}
            </p>
          )}
          {note && (
            <p className="sm" role="status">
              {note}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="sm mut" style={{ maxWidth: '75ch' }}>
            Sign in to keep your planner on all your devices: laptop, iPad and iPhone. Each person has their own account and sees only their
            own data. Without an account the planner works too, but only in this browser.
          </p>
          {note && (
            <p className="sm" role="status">
              {note}
            </p>
          )}
          <SignInForm />
          <p className="sm mut" style={{ maxWidth: '75ch' }}>
            The first time you sign in, what this browser already holds goes into your account. In the planner installed on the iPad or
            iPhone home screen, sign in with a password or Google: an email link opens in Safari instead.
          </p>
        </>
      )}
      <p className="sm mut">Accounts and data are kept with Google Firebase in Frankfurt. Delete your account here at any time.</p>
    </SetCard>
  );
}
