// Uploads a built site to Firebase Hosting (https://atpl-planner.web.app) through its REST API:
//   node deploy-hosting.mjs <folder>
// Signed in with the project's service account key (FIREBASE_SERVICE_ACCOUNT, JSON). Written here instead of
// using firebase-tools, so that no other package runs next to that key. Never prints the key or the token.
import { createHash, createSign } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const API = 'https://firebasehosting.googleapis.com/v1beta1';

/** What the browser may keep: hashed files for good; the page, the worker and the version are always asked for. */
export const CONFIG = {
  headers: [
    { glob: '/assets/**', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } },
    ...['/', '/index.html', '/sw.js', '/version.json', '/atpl-planner-extension.zip', '/atpl-planner.user.js', '/atpl-planner.meta.js'].map(
      (glob) => ({
        glob,
        headers: { 'Cache-Control': 'no-cache' },
      }),
    ),
  ],
};

/** Every file of a folder as Hosting wants it: its path on the site, the gzipped bytes and their SHA-256. */
export function siteFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => {
      const full = join(f.parentPath, f.name);
      const body = gzipSync(readFileSync(full), { level: 9 });
      return { path: `/${relative(dir, full).split(sep).join('/')}`, body, hash: createHash('sha256').update(body).digest('hex') };
    })
    .sort((a, b) => (a.path < b.path ? -1 : 1));
}

async function ask(url, init, what) {
  const r = await fetch(url, init);
  if (r.ok) return r.json().catch(() => ({}));
  const text = await r.text();
  let message = '';
  try {
    message = JSON.parse(text).error?.message ?? '';
  } catch {
    // no JSON: the status says enough
  }
  throw new Error(`${what}: ${r.status}${message ? ` ${message}` : ''}`);
}

/** An access token from the service account key (a JWT signed with it, RS256). */
async function token(key) {
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const aud = key.token_uri ?? 'https://oauth2.googleapis.com/token';
  const iat = Math.floor(Date.now() / 1000);
  const claim = { iss: key.client_email, scope: 'https://www.googleapis.com/auth/firebase', aud, iat, exp: iat + 1800 };
  const text = `${part({ alg: 'RS256', typ: 'JWT' })}.${part(claim)}`;
  const sig = createSign('RSA-SHA256').update(text).sign(key.private_key).toString('base64url');
  const body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${text}.${sig}` });
  return (await ask(aud, { method: 'POST', body }, 'Signing in with the service account key')).access_token;
}

/** Uploads the folder as a new version and makes it live; the site changes only with the last step. */
export async function deploy(dir, key, site = key.project_id) {
  const files = siteFiles(dir);
  if (!files.some((f) => f.path === '/index.html')) throw new Error(`${dir} holds no built site (index.html is missing)`);
  const headers = { Authorization: `Bearer ${await token(key)}`, 'Content-Type': 'application/json' };
  const post = (path, body, what) => ask(`${API}/${path}`, { method: 'POST', headers, body: JSON.stringify(body) }, what);

  const { name } = await post(`sites/${site}/versions`, { config: CONFIG }, 'Creating a version');
  const need = await post(`${name}:populateFiles`, { files: Object.fromEntries(files.map((f) => [f.path, f.hash])) }, 'Listing the files');
  const wanted = new Set(need.uploadRequiredHashes ?? []);
  const missing = files.filter((f) => wanted.delete(f.hash));
  // several at once, and a second and third try each: new pictures can be a thousand files
  const send = async (f) => {
    for (let left = 2; ; left--)
      try {
        return await ask(
          `${need.uploadUrl}/${f.hash}`,
          { method: 'POST', headers: { ...headers, 'Content-Type': 'application/octet-stream' }, body: f.body },
          `Uploading ${f.path}`,
        );
      } catch (e) {
        if (!left) throw e;
      }
  };
  const queue = [...missing];
  await Promise.all(
    Array.from({ length: 10 }, async () => {
      for (let f = queue.shift(); f; f = queue.shift()) await send(f);
    }),
  );
  await ask(
    `${API}/${name}?update_mask=status`,
    { method: 'PATCH', headers, body: JSON.stringify({ status: 'FINALIZED' }) },
    'Finishing the version',
  );
  await post(`sites/${site}/releases?versionName=${encodeURIComponent(name)}`, {}, 'Making it live');
  return { files: files.length, uploaded: missing.length, url: `https://${site}.web.app/` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let key;
  try {
    key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT ?? '');
  } catch {
    console.error('The secret FIREBASE_SERVICE_ACCOUNT is missing or not the JSON key file.');
    process.exit(1);
  }
  try {
    const r = await deploy(process.argv[2] ?? 'dist', key);
    console.log(`${r.url}: ${r.files} files, ${r.uploaded} new.`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
