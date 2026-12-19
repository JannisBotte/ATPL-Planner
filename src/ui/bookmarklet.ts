/** The Safari bookmark "ATPL Prepare" for iPad and iPhone: whether it is set up on this device, and its text. */
import { useSyncExternalStore } from 'react';

const KEY = 'atplPlanner.bookmarklet';
const listeners = new Set<() => void>();

export const bookmarkletOn = () => {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
};
export function setBookmarkletOn(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, 'on');
    else localStorage.removeItem(KEY);
  } catch {
    // private mode: nothing kept
  }
  listeners.forEach((l) => l());
}
export const useBookmarklet = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    bookmarkletOn,
    () => false,
  );

/** The bookmark's address: the script built from extension/src/bookmarklet.ts, as a javascript: link. */
export async function bookmarkletText(): Promise<string> {
  const r = await fetch(`${import.meta.env.BASE_URL}atpl-prepare.js`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`could not load it (${r.status})`);
  return 'javascript:' + encodeURIComponent((await r.text()).trim());
}
