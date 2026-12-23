/**
 * Where the planner lives. It moves from GitHub Pages to its own address: both work with the extension, and the old
 * one says in its version.json (`home`) once the new one is the place to go, so the move needs no further update.
 */
export const OLD_SITE = 'https://jannisbotte.github.io/ATPL-Planner/';
export const NEW_SITE = 'https://atpl-planner.web.app/';

export interface SiteInfo {
  url: string;
  /** The extension version offered there. */
  extension?: string;
}

/** The planner's address and the extension offered there, or null when neither answers. */
export async function findSite(get: typeof fetch = fetch): Promise<SiteInfo | null> {
  const read = async (url: string) => {
    try {
      const r = await get(`${url}version.json?t=${Date.now()}`, { cache: 'no-store' });
      return r.ok ? ((await r.json()) as { extension?: string; home?: string }) : null;
    } catch {
      return null;
    }
  };
  const old = await read(OLD_SITE);
  if (old && old.home !== NEW_SITE) return { url: OLD_SITE, extension: old.extension };
  const now = await read(NEW_SITE);
  if (now) return { url: NEW_SITE, extension: now.extension };
  return old ? { url: OLD_SITE, extension: old.extension } : null;
}
