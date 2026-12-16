// What a build is: version, commit and time; used by vite.config.ts (kept in plain JS so it needs no Node types).
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

function commit() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'local';
  }
}

export const BUILD = {
  version: read('./package.json').version,
  commit: commit(),
  builtAt: new Date().toISOString(),
  extension: read('./extension/public/manifest.json').version,
};
