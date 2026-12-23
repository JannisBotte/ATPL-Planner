import { describe, expect, it } from 'vitest';
import manifest from '../public/manifest.json';
import { findSite, NEW_SITE, OLD_SITE } from './site';

/** A web where only these sites answer, each with its version.json. */
const web = (sites: Record<string, object>) =>
  (async (u: string) => {
    const hit = Object.entries(sites).find(([k]) => u.startsWith(k));
    if (!hit) throw new Error('offline');
    return new Response(JSON.stringify(hit[1]));
  }) as unknown as typeof fetch;

describe('the planner’s address', () => {
  it('stays the old one until that names the new one', async () => {
    const now = { [NEW_SITE]: { extension: '2.0.0' } };
    expect(await findSite(web({ ...now, [OLD_SITE]: { extension: '1.0.0' } }))).toEqual({ url: OLD_SITE, extension: '1.0.0' });
    expect(await findSite(web({ ...now, [OLD_SITE]: { extension: '1.0.0', home: NEW_SITE } }))).toEqual({
      url: NEW_SITE,
      extension: '2.0.0',
    });
  });

  it('is the one that answers, and never one it does not know', async () => {
    expect((await findSite(web({ [NEW_SITE]: { extension: '2.0.0' } })))?.url).toBe(NEW_SITE);
    expect((await findSite(web({ [OLD_SITE]: { home: NEW_SITE } })))?.url).toBe(OLD_SITE);
    expect((await findSite(web({ [OLD_SITE]: { home: 'https://example.com/' } })))?.url).toBe(OLD_SITE);
    expect(await findSite(web({}))).toBeNull();
  });

  it('is open to the extension at both addresses', () => {
    const page = manifest.content_scripts.find((c) => c.js.includes('planner.js'))!;
    for (const site of [OLD_SITE, NEW_SITE]) {
      expect(manifest.host_permissions).toContain(`${site}*`);
      expect(page.matches).toContain(`${site}*`);
    }
  });
});
