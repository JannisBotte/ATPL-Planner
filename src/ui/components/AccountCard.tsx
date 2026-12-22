import { useEffect, useState } from 'react';
import { useStore } from '../../store/useStore';
import { useAccount, startAccount } from '../../sync/accountSession';
import { setDataOwner } from '../../sync/accountSync';
import { syncNow, useSyncStatus } from '../../sync/autoSync';
import { accountsAvailable } from '../../sync/firebaseConfig';
import { ago } from '../time';
import Icon from './Icon';

type Mode = 'link' | 'password' | 'create';

/** Sign in, see the account's sync, sign out or delete the account. */
export default function AccountCard() {
  const session = useAccount();
  const status = useSyncStatus();
  const reset = useStore((s) => s.reset);
  const [mode, setMode] = useState<Mode>('link');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  // the card needs to know who is signed in: load accounts now
  useEffect(() => void startAccount(), []);
  if (!accountsAvailable()) return null;

  const run = async (f: (a: typeof import('../../sync/firebase')) => Promise<string | void>) => {
    setBusy(true);
    setErr('');
    setNote('');
    try {
      const a = await import('../../sync/firebase');
      const msg = await f(a).catch((e) => {
        throw new Error(a.accountError(e));
      });
      if (msg) setNote(msg);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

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
    <section className="card account-card" id="set-account">
      <h2>Your account</h2>
      {user === undefined ? (
        <p className="sm mut">Loading…</p>
      ) : user ? (
        <>
          <p className={`sync-line ${status.state}`} role="status">
            <Icon name="cloud" /> <b>Signed in as {user.email ?? 'you'}.</b> {line}
          </p>
          <p className="sm mut" style={{ maxWidth: '75ch' }}>
            Your plan, results, exams, timetable and settings are kept in your account and are the same on every device where you sign in.
            Only you can see them.
          </p>
          <div className="row">
            <button className="pri" disabled={busy || status.state === 'syncing'} onClick={() => void syncNow()}>
              Sync now
            </button>
            <button
              disabled={busy}
              onClick={() =>
                void run(async (a) => {
                  const wipe = confirm(
                    'Sign out. Also remove your data from this browser? (OK: remove it, for a shared computer. Cancel: keep it here.)',
                  );
                  await syncNow();
                  await a.signOutAccount();
                  if (wipe) {
                    reset();
                    setDataOwner(null);
                  }
                  return wipe ? 'Signed out, and your data was removed from this browser.' : 'Signed out. Your data stays in this browser.';
                })
              }
            >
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
        </>
      ) : (
        <>
          <p className="sm mut" style={{ maxWidth: '75ch' }}>
            Sign in to keep your planner on all your devices: laptop, iPad and iPhone. Each person has their own account and sees only their
            own data. Without an account the planner works too, but only in this browser.
          </p>
          {session.needEmail && (
            <p className="callout">
              <Icon name="info" />
              <span>This sign-in link was opened in another browser: enter your email once more to finish.</span>
            </p>
          )}
          <div className="seg" role="group" aria-label="How to sign in">
            {(
              [
                ['link', 'Email link'],
                ['password', 'Password'],
                ['create', 'New account'],
              ] as const
            ).map(([m, label]) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
                {label}
              </button>
            ))}
          </div>
          <form
            className="account-form"
            onSubmit={(e) => {
              e.preventDefault();
              const mail = email.trim();
              if (!mail) return setErr('Enter your email.');
              if (session.needEmail)
                return void run(async (a) => {
                  await a.finishSignInLink(mail);
                  useAccount.setState({ needEmail: false });
                });
              if (mode === 'link')
                return void run(async (a) => {
                  await a.sendSignInLink(mail);
                  return `A sign-in link is on its way to ${mail}. Open it on this device: you are then signed in. (Check the spam folder too.)`;
                });
              return void run(async (a) => {
                if (mode === 'create') await a.createWithPassword(mail, password);
                else await a.signInWithPassword(mail, password);
                setPassword('');
              });
            }}
          >
            <label className="f">
              Email
              <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            {mode !== 'link' && !session.needEmail && (
              <label className="f">
                Password
                <input
                  type="password"
                  autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                  value={password}
                  minLength={6}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
            )}
            <div className="row">
              <button className="pri" type="submit" disabled={busy}>
                {session.needEmail
                  ? 'Finish signing in'
                  : mode === 'link'
                    ? 'Send sign-in link'
                    : mode === 'create'
                      ? 'Create account'
                      : 'Sign in'}
              </button>
              {mode === 'password' && (
                <button
                  type="button"
                  className="ghost"
                  disabled={busy}
                  onClick={() => {
                    const mail = email.trim();
                    if (!mail) return setErr('Enter your email first.');
                    void run(async (a) => (await a.resetPassword(mail), `An email to set a new password is on its way to ${mail}.`));
                  }}
                >
                  Forgot password
                </button>
              )}
            </div>
          </form>
          <div className="row">
            <button disabled={busy} onClick={() => void run(async (a) => void (await a.signInWithGoogle()))}>
              <Icon name="user" />
              Sign in with Google
            </button>
          </div>
          <p className="sm mut" style={{ maxWidth: '75ch' }}>
            The first time you sign in, what this browser already holds goes into your account. In the planner installed on the iPad or
            iPhone home screen, sign in with a password or Google: an email link opens in Safari instead.
          </p>
        </>
      )}
      {(err || session.error) && (
        <p className="sm bad" role="alert">
          {err || session.error}
        </p>
      )}
      {note && (
        <p className="sm" role="status">
          {note}
        </p>
      )}
      <p className="sm mut">Accounts and data are kept with Google Firebase in Frankfurt. Delete your account here at any time.</p>
    </section>
  );
}
