import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readGist } from './gist';

declare const process: { env: Record<string, string | undefined> };

const ID = 'abc123';
let root = '';

function answer(status: number, body: unknown = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
}

beforeEach(() => {
  // a made-up gist, as git serves it
  root = mkdtempSync(join(tmpdir(), 'gist-test-'));
  const repo = join(root, `${ID}.git`);
  const git = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { stdio: 'ignore' });
  execFileSync('git', ['init', '--quiet', repo], { stdio: 'ignore' });
  writeFileSync(join(repo, 'atpl-planner.json'), '{"made":"up"}');
  writeFileSync(join(repo, 'push.json'), '{"devices":[]}');
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '--quiet', '-m', 'files');
  process.env.GIST_API = 'https://api.example.invalid/gists';
  process.env.GIST_GIT = `file://${root}`;
});

afterEach(() => {
  vi.unstubAllGlobals();
  rmSync(root, { recursive: true, force: true });
  delete process.env.GIST_API;
  delete process.env.GIST_GIT;
});

describe('reading the planner gist for reminders', () => {
  it('reads the files from the gist API', async () => {
    answer(200, { files: { 'atpl-planner.json': { content: '{}' } } });
    expect(await readGist(ID)).toEqual({ 'atpl-planner.json': '{}' });
  });

  it('reads the gist by git when the API is at its limit', async () => {
    answer(403);
    const log: string[] = [];
    expect(await readGist(ID, (s) => log.push(s))).toEqual({ 'atpl-planner.json': '{"made":"up"}', 'push.json': '{"devices":[]}' });
    expect(log[0]).toMatch(/hourly limit/);
  });

  it('says to check the secret when the gist does not exist', async () => {
    answer(404);
    await expect(readGist(ID)).rejects.toThrow(/check the secret/);
    answer(429);
    await expect(readGist('fff999')).rejects.toThrow(/by git either: check the secret/);
    await expect(readGist('not/an id')).rejects.toThrow(/does not look right/);
  });
});
