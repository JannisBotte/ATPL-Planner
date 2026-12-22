/**
 * Reads every account's planner data and reminder settings for the reminder job, from Firestore through its
 * REST API, signed in as the project's service account (the secret FIREBASE_SERVICE_ACCOUNT: the JSON key file).
 * Only reads. Never logs a user id, an email or any of the data: the job's log is public.
 *
 * FIRESTORE_EMULATOR_HOST (tests only): read from the emulator instead, without a key.
 */
declare const process: { env: Record<string, string | undefined> };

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

/** Every account that has reminder settings, with its planner data. */
export async function readAccounts(sa: ServiceAccount | null): Promise<AccountDocs[]> {
  const emu = process.env.FIRESTORE_EMULATOR_HOST;
  const project = sa?.project_id ?? process.env.FIREBASE_PROJECT ?? '';
  if (!emu && !sa) return [];
  const base = emu ? `http://${emu}/v1` : 'https://firestore.googleapis.com/v1';
  const token = emu ? 'owner' : await accessToken(sa!);
  const r = await fetch(`${base}/projects/${project}/databases/(default)/documents:runQuery`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'data', allDescendants: true }] } }),
  });
  if (!r.ok) throw new Error(`Firestore answered ${r.status}`);
  return accountsFrom(await r.json()).filter((a) => a.push);
}
