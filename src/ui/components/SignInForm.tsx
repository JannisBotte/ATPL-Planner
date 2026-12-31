import { useState } from 'react';
import { useAccount } from '../../sync/accountSession';
import { useAccountRun } from '../account';
import Icon from './Icon';

type Mode = 'link' | 'password' | 'create';

/** The ways to sign in: email link, password, a new account, or Google. */
export default function SignInForm({ first = 'link' }: { first?: Mode }) {
  const session = useAccount();
  const { busy, note, err, setErr, run } = useAccountRun();
  const [mode, setMode] = useState<Mode>(first);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  return (
    <div className="signin">
      {session.needEmail && (
        <p className="callout">
          <Icon name="info" />
          <span>This sign-in link was opened in another browser: enter your email once more to finish.</span>
        </p>
      )}
      <button type="button" className="google-btn" disabled={busy} onClick={() => void run(async (a) => void (await a.signInWithGoogle()))}>
        <Icon name="user" />
        Continue with Google
      </button>
      <p className="or sm mut">
        <span>or with your email</span>
      </p>
      <div className="seg seg-fit" role="group" aria-label="How to sign in">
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
      <p className="sm mut seg-help">
        {mode === 'link'
          ? 'No password: we email you a link, and opening it signs you in. Works for new and existing accounts.'
          : mode === 'password'
            ? 'For an account you created with a password.'
            : 'Choose a password (at least 6 characters) to sign in with on all your devices.'}
      </p>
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
              return `A sign-in link is on its way to ${mail}. Open it on this device to sign in (check the spam folder too).`;
            });
          if (password.length < 6) return setErr('Enter your password (at least 6 characters).');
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
      {(err || session.error) && (
        <p className="sm bad" role="alert">
          {err || session.error}
        </p>
      )}
      {note && (
        <p className="sm ok-note" role="status">
          {note}
        </p>
      )}
    </div>
  );
}
