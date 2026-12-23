/**
 * Reads the accounts' reminder settings and plans for the reminder service (src/push/worker.ts) and the
 * GitHub job (src/push/send.ts), from Firestore through its REST API, signed in as the project's service
 * account (the secret FIREBASE_SERVICE_ACCOUNT: the JSON key file). Only reads. Never logs a user id, an
 * email or any of the data.
 */

/** The parts of a service account key the job needs. */
export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}

export function parseServiceAccount(text: string | undefined): ServiceAccount | null {
  if (!text?.trim()) return null;
  try {
    const o = JSON.parse(text);
    if (typeof o?.project_id === 'string' && typeof o.client_email === 'string' && typeof o.private_key === 'string') return o;
  } catch {
    // not JSON
  }
  throw new Error(
    'FIREBASE_SERVICE_ACCOUNT is not a service account key (the JSON file from Firebase › Project settings › Service accounts)',
  );
}

const b64url = (b: Uint8Array | string) =>
  (typeof b === 'string' ? btoa(b) : btoa(String.fromCharCode(...b))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** An access token for Firestore, from a JWT signed with the service account's key (RS256). */
export async function accessToken(sa: ServiceAccount, now = Date.now()): Promise<string> {
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const iat = Math.floor(now / 1000);
  const aud = sa.token_uri ?? 'https://oauth2.googleapis.com/token';
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(
    JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud, iat, exp: iat + 3600 }),
  );
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${body}`)));
  const r = await fetch(aud, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${body}.${b64url(sig)}` }),
  });
  if (!r.ok) throw new Error(`Google refused the service account key (${r.status}): check the secret FIREBASE_SERVICE_ACCOUNT`);
  return (await r.json()).access_token;
}

/** A Firestore REST value as plain JSON. */
export function plain(v: unknown): unknown {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  if ('stringValue' in o) return o.stringValue;
  if ('integerValue' in o) return Number(o.integerValue);
  if ('doubleValue' in o) return o.doubleValue;
  if ('booleanValue' in o) return o.booleanValue;
  if ('timestampValue' in o) return o.timestampValue;
  if ('nullValue' in o) return null;
  if ('arrayValue' in o) return ((o.arrayValue as { values?: unknown[] }).values ?? []).map(plain);
  if ('mapValue' in o) return fields((o.mapValue as { fields?: Record<string, unknown> }).fields);
  return undefined;
}
const fields = (f: Record<string, unknown> | undefined) => Object.fromEntries(Object.entries(f ?? {}).map(([k, v]) => [k, plain(v)]));

/** One account's documents: the planner data and the reminder settings, as stored by the app. */
export interface AccountDocs {
  uid: string;
  planner?: Record<string, unknown>;
  push?: Record<string, unknown>;
}

/** Groups a runQuery answer (every document named users/{uid}/data/{name}) by account. */
export function accountsFrom(rows: { document?: { name?: string; fields?: Record<string, unknown> } }[]): AccountDocs[] {
  const by = new Map<string, AccountDocs>();
  for (const row of rows) {
    const m = /\/documents\/users\/([^/]+)\/data\/(planner|push)$/.exec(row.document?.name ?? '');
    if (!m) continue;
    const a = by.get(m[1]) ?? { uid: m[1] };
    a[m[2] as 'planner' | 'push'] = fields(row.document!.fields);
    by.set(m[1], a);
  }
  return [...by.values()];
}

/** How to reach Firestore: where, and as whom. */
export interface Access {
  /** The documents' address, without a slash at the end. */
  docs: string;
  token: string;
}

/** Access to the project's Firestore with a token of its service account. */
export const accessWith = (sa: Pick<ServiceAccount, 'project_id'>, token: string): Access => ({
  docs: `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents`,
  token,
});

/** The Firestore emulator (tests only), which needs no key. */
export const emulatorAccess = (host: string, project: string): Access => ({
  docs: `http://${host}/v1/projects/${project}/databases/(default)/documents`,
  token: 'owner',
});

/** Every account's reminder settings, without the (large) planner data. */
export async function readPushSettings(at: Access): Promise<{ uid: string; text: string }[]> {
  const r = await fetch(`${at.docs}:runQuery`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${at.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: { select: { fields: [{ fieldPath: 'text' }] }, from: [{ collectionId: 'data', allDescendants: true }] },
    }),
  });
  if (!r.ok) throw new Error(`Firestore answered ${r.status}`);
  return accountsFrom(await r.json()).flatMap((a) => (typeof a.push?.text === 'string' ? [{ uid: a.uid, text: a.push.text }] : []));
}

/** One account's planner document as the app stored it (src/sync/cloudData.ts); null when there is none. */
export async function readPlanner(at: Access, uid: string): Promise<Record<string, unknown> | null> {
  const r = await fetch(`${at.docs}/users/${encodeURIComponent(uid)}/data/planner`, { headers: { Authorization: `Bearer ${at.token}` } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Firestore answered ${r.status} for a plan`);
  return fields((await r.json()).fields);
}
