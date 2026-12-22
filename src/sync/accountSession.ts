/**
 * Who is signed in, for the UI. The Firebase SDK is loaded at start only when this browser has an
 * account or the page was opened from a sign-in link; otherwise when the account card asks for it.
 */
import { create } from 'zustand';
import { loadAccount, saveAccount } from './accountSync';
import { syncNow, useSyncStatus } from './autoSync';
import { accountsAvailable } from './firebaseConfig';

export interface AccountSession {
  /** null: signed out; undefined: not known yet (SDK not loaded). */
  user?: { uid: string; email?: string; name?: string; provider?: string } | null;
  /** A sign-in link was opened in a browser that does not know its email. */
  needEmail?: boolean;
  error?: string;
}

export const useAccount = create<AccountSession>(() => ({ user: loadAccount() ? undefined : null }));

let started: Promise<void> | null = null;

/** Loads the SDK (once), finishes a sign-in link and follows sign-ins and sign-outs. */
export function startAccount(): Promise<void> {
  if (!accountsAvailable()) return Promise.resolve();
  started ??= (async () => {
    const f = await import('./firebase');
    try {
      if (f.openedFromLink()) {
        const r = await f.finishSignInLink();
        if (r === 'need-email') useAccount.setState({ needEmail: true });
      }
    } catch (e) {
      useAccount.setState({ error: f.accountError(e) });
    }
    await f.watchUser((u) => {
      if (u) {
        const old = loadAccount();
        if (old?.uid !== u.uid) saveAccount({ uid: u.uid, email: u.email ?? undefined });
        useAccount.setState({
          user: { uid: u.uid, email: u.email ?? undefined, name: u.displayName ?? undefined, provider: u.providerData[0]?.providerId },
        });
        if (old?.uid !== u.uid) void syncNow();
      } else {
        if (loadAccount()) {
          saveAccount(null);
          useSyncStatus.setState({ state: 'off', at: undefined, message: undefined });
          void syncNow();
        }
        useAccount.setState({ user: null });
      }
    });
  })().catch((e) => {
    started = null;
    useAccount.setState({ error: e instanceof Error ? e.message : 'Accounts could not be loaded.' });
  });
  return started;
}

/** At start: only when there is something to do, so the SDK stays unloaded for everyone else. */
export function startAccountIfUsed() {
  if (!accountsAvailable()) return;
  const link = /[?&]mode=signIn\b/.test(location.search);
  if (loadAccount() || link) void startAccount();
}
