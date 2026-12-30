/**
 * Keeping the planner and the extension current: the build this page runs, a check for a newer
 * deploy (version.json next to the app), and the version of the extension in this browser.
 */
import { useEffect, useState } from 'react';
import { create } from 'zustand';

export interface Build {
  version: string;
  commit: string;
  builtAt: string;
  extension: string;
}

export const BUILD: Build = __APP_BUILD__;

/** -1, 0 or 1 for dotted version numbers ("0.3.0" < "0.4.0"). */
export function compareVersions(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

export const builtLabel = (b: Build) =>
  `${b.version} · ${b.commit} · ${new Date(b.builtAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;

/** The extension says hello with its version when it runs on this page (extension/src/planner.ts). */
export const useExtensionInfo = create<{
  version?: string;
  /** It is the Safari script on an iPad or iPhone (extension/src/safari.ts), not the extension. */
  safari?: boolean;
  /** When the extension last looked at each bank's open tab, new figures or not. */
  checked: Partial<Record<'atplq' | 'freetas', string>>;
  /** This device's key for using your devices together: whose, and which (src/link/). */
  linked?: { uid: string; id: string };
  set: (v: string, checked?: unknown, safari?: boolean, linked?: unknown) => void;
}>()((set) => ({
  checked: {},
  set: (version, checked, safari, linked) => {
    const c: Partial<Record<'atplq' | 'freetas', string>> = {};
    if (checked && typeof checked === 'object')
      for (const b of ['atplq', 'freetas'] as const) {
        const v = (checked as Record<string, unknown>)[b];
        if (typeof v === 'string' && !Number.isNaN(Date.parse(v))) c[b] = v;
      }
    const l = linked as { uid?: unknown; id?: unknown } | null | undefined;
    set({
      version,
      checked: c,
      safari,
      linked: typeof l?.uid === 'string' && typeof l.id === 'string' ? { uid: l.uid, id: l.id } : undefined,
    });
  },
}));

const RELOADED = 'atplPlanner.reloadedFor';
const EVERY = 10 * 60_000;

/**
 * Looks for a newer deploy when the page opens, every 10 minutes and when you come back to it.
 * Found right after opening (or while the page is in the background): reloads at once, so you start on
 * the current version. Otherwise it returns the newer build so the page can offer a reload.
 */
export function useUpdateCheck(): Build | null {
  const [latest, setLatest] = useState<Build | null>(null);
  useEffect(() => {
    if (import.meta.env.DEV) return;
    const opened = Date.now();
    let stop = false;
    const check = async () => {
      try {
        const r = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!r.ok) return;
        const b = (await r.json()) as Build;
        if (stop || !b?.builtAt || b.builtAt <= BUILD.builtAt) return;
        const fresh = Date.now() - opened < 15_000 || document.visibilityState === 'hidden';
        if (fresh && sessionStorage.getItem(RELOADED) !== b.builtAt) {
          sessionStorage.setItem(RELOADED, b.builtAt);
          location.reload();
          return;
        }
        setLatest(b);
      } catch {
        // offline: try again later
      }
    };
    void check();
    const t = window.setInterval(check, EVERY);
    const onShow = () => document.visibilityState === 'visible' && void check();
    document.addEventListener('visibilitychange', onShow);
    return () => {
      stop = true;
      clearInterval(t);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, []);
  return latest;
}
