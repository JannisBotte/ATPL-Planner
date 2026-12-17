/**
 * Reads a planner gist for the reminder job. The gist API comes first; GitHub refuses it with 403 or 429
 * once the hourly limit for calls without a login is used up, which happens often on GitHub's shared job
 * machines. Then the same gist is read as a git repository (gist.github.com), which needs no login and has
 * no such limit. Error messages never name the gist id, as the job's log is public.
 */
declare const process: { env: Record<string, string | undefined> };

/** A gist's files by name, read whole. */
export type GistFiles = Record<string, string>;

interface ApiFile {
  content?: string;
  truncated?: boolean;
  raw_url?: string;
}

const ID = /^[0-9a-f]+$/i;

export async function readGist(id: string, log: (s: string) => void = () => {}): Promise<GistFiles> {
  const url = `${process.env.GIST_API ?? 'https://api.github.com/gists'}/${encodeURIComponent(id)}`;
  const r = await fetch(url, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'atpl-planner-reminders' } });
  if (r.status === 404) throw new Error('GitHub has no gist with that id: check the secret PLANNER_GISTS');
  if (r.status === 403 || r.status === 429) {
    log('the gist API is at its hourly limit, reading the gist by git instead');
    return readByGit(id);
  }
  if (!r.ok) throw new Error(`GitHub answered ${r.status} for a gist`);
  const files: Record<string, ApiFile> = (await r.json()).files ?? {};
  const out: GistFiles = {};
  for (const [name, f] of Object.entries(files)) {
    const text = f.truncated && f.raw_url ? await (await fetch(f.raw_url)).text() : f.content;
    if (text != null) out[name] = text;
  }
  return out;
}

async function readByGit(id: string): Promise<GistFiles> {
  if (!ID.test(id)) throw new Error('the gist id in PLANNER_GISTS does not look right');
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, readdirSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'gist-'));
  try {
    try {
      const base = process.env.GIST_GIT ?? 'https://gist.github.com';
      execFileSync('git', ['clone', '--quiet', '--depth', '1', `${base}/${id}.git`, dir], { stdio: 'ignore', timeout: 60_000 });
    } catch {
      throw new Error('the gist could not be read by git either: check the secret PLANNER_GISTS');
    }
    const out: GistFiles = {};
    for (const name of readdirSync(dir)) if (!name.startsWith('.')) out[name] = readFileSync(join(dir, name), 'utf8');
    return out;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
