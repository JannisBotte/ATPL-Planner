import { useSyncExternalStore } from 'react';

/** Light or dark: the device's setting, or one the user chose. Kept on this device only, not synced. */
export type ThemeChoice = 'system' | 'light' | 'dark';
const KEY = 'atplPlanner.theme';
const EVENT = 'atpl-theme';
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

export function getTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export const effectiveTheme = (c: ThemeChoice): 'light' | 'dark' => (c === 'system' ? (media().matches ? 'dark' : 'light') : c);

/** Sets the colour scheme on the page and the browser bar to match the app bar. */
export function applyTheme(c: ThemeChoice = getTheme()) {
  const root = document.documentElement;
  if (c === 'system') delete root.dataset.theme;
  else root.dataset.theme = c;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', effectiveTheme(c) === 'dark' ? '#131a25' : '#ffffff');
}

export function setTheme(c: ThemeChoice) {
  try {
    if (c === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, c);
  } catch {
    /* private mode: it still applies for this visit */
  }
  applyTheme(c);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  const m = media();
  const onSystem = () => {
    applyTheme();
    cb();
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', onSystem);
  m.addEventListener('change', onSystem);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener('storage', onSystem);
    m.removeEventListener('change', onSystem);
  };
}

/** The choice and the scheme in use now, following the device while the choice is 'system'. */
export function useTheme(): { choice: ThemeChoice; now: 'light' | 'dark' } {
  const choice = useSyncExternalStore(subscribe, getTheme, () => 'system' as ThemeChoice);
  const now = useSyncExternalStore(
    subscribe,
    () => effectiveTheme(getTheme()),
    () => 'light' as const,
  );
  return { choice, now };
}
