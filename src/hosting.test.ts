import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error plain JavaScript, run by the workflow as it is
import { CONFIG, deploy } from '../deploy-hosting.mjs';

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const key = { project_id: 'demo', client_email: 'a@example.com', private_key: privateKey };

function site() {
  const dir = mkdtempSync(join(tmpdir(), 'site-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<p>planner</p>');
  writeFileSync(join(dir, 'assets', 'a.js'), 'let a = 1;');
  return dir;
}

describe('upload to Firebase Hosting', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uploads only what is missing and goes live last', async () => {
    const calls: string[] = [];
    const sent: Record<string, string> = {};
    vi.stubGlobal('fetch', async (u: string, o: { method: string; body: unknown }) => {
      const at = `${o.method} ${u.replace('https://firebasehosting.googleapis.com/v1beta1/', '')}`;
      calls.push(at.replace(/[0-9a-f]{64}/, '<hash>'));
      if (u.includes('oauth2')) return Response.json({ access_token: 't' });
      if (u.endsWith('/versions')) {
        expect(JSON.parse(o.body as string)).toEqual({ config: CONFIG });
        return Response.json({ name: 'sites/demo/versions/v1' });
      }
      if (u.endsWith(':populateFiles')) {
        const files = JSON.parse(o.body as string).files as Record<string, string>;
        expect(Object.keys(files)).toEqual(['/assets/a.js', '/index.html']);
        return Response.json({ uploadRequiredHashes: [files['/assets/a.js']], uploadUrl: 'https://upload.example/x' });
      }
      if (u.startsWith('https://upload.example')) {
        const bytes = Buffer.from(o.body as Uint8Array);
        expect(createHash('sha256').update(bytes).digest('hex')).toBe(u.split('/').at(-1));
        sent.text = gunzipSync(bytes).toString();
      }
      return Response.json({});
    });
    expect(await deploy(site(), key)).toEqual({ files: 2, uploaded: 1, url: 'https://demo.web.app/' });
    expect(sent.text).toBe('let a = 1;');
    expect(calls).toEqual([
      'POST https://oauth2.googleapis.com/token',
      'POST sites/demo/versions',
      'POST sites/demo/versions/v1:populateFiles',
      'POST https://upload.example/x/<hash>',
      'PATCH sites/demo/versions/v1?update_mask=status',
      'POST sites/demo/releases?versionName=sites%2Fdemo%2Fversions%2Fv1',
    ]);
  });

  it('stops before going live when a step fails, and says which', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (u: string) => {
      calls.push(u);
      if (u.includes('oauth2')) return Response.json({ access_token: 't' });
      return Response.json({ error: { message: 'Site not found' } }, { status: 404 });
    });
    await expect(deploy(site(), key)).rejects.toThrow('Creating a version: 404 Site not found');
    expect(calls.some((c) => c.includes('releases'))).toBe(false);
    await expect(deploy(mkdtempSync(join(tmpdir(), 'none-')), key)).rejects.toThrow('index.html is missing');
  });
});
