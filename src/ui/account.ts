/** Shared bits of the account UI: running an account action with its message, and signing out. */
import { useState } from 'react';
import { usePending, useStore } from '../store/useStore';
import { setDataOwner } from '../sync/accountSync';
import { syncNow, useSyncStatus } from '../sync/autoSync';

export type AccountApi = typeof import('../sync/firebase');

/** Runs an account action, with busy state, its message and its error in plain words. */
export function useAccountRun() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const run = async (f: (a: AccountApi) => Promise<string | void>) => {
    setBusy(true);
    setErr('');
    setNote('');
    try {
      const a = await import('../sync/firebase');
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
  return { busy, note, err, setErr, run };
}

/** Signs out after a last sync; on a shared computer, also removes the data from this browser. */
export async function signOutHere(a: AccountApi): Promise<string> {
  const wipe = confirm('Sign out. Also remove your data from this browser? (OK: remove it, for a shared computer. Cancel: keep it here.)');
  await syncNow();
  // what has not reached the account yet would be gone for good
  if (wipe && useSyncStatus.getState().state !== 'ok')
    throw new Error('The last sync did not work, so your data stays here for now. Try again when you are online.');
  await a.signOutAccount();
  if (wipe) {
    useStore.getState().reset();
    usePending.getState().clear();
    setDataOwner(null);
  }
  return wipe ? 'Signed out, and your data was removed from this browser.' : 'Signed out. Your data stays in this browser.';
}

/** The name to show for someone: their nickname, else the start of their email. */
export const shownName = (nick: string, email?: string) => nick.trim() || email?.split('@')[0] || 'You';
