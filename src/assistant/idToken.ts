/** Checks a Firebase sign-in token without Firebase's server SDK: Google's signature, this project, not expired. */
const KEYS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

type Key = JsonWebKey & { kid?: string };
let kept: { keys: Key[]; until: number } | null = null;

const bytes = (b64url: string) => Uint8Array.from(atob(b64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const json = (part: string) => JSON.parse(new TextDecoder().decode(bytes(part))) as Record<string, unknown>;

async function googleKeys(now: number): Promise<Key[]> {
  if (kept && kept.until > now) return kept.keys;
  const res = await fetch(KEYS);
  if (!res.ok) throw new Error(`Google's keys: ${res.status}`);
  const { keys } = (await res.json()) as { keys: Key[] };
  const age = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '')?.[1] ?? 600);
  kept = { keys, until: now + age * 1000 };
  return keys;
}

/** The user's id, or null when the token is not a valid sign-in to this project. */
export async function verifyIdToken(token: string, project: string, now = Date.now(), keysOf = googleKeys): Promise<string | null> {
  const parts = token.split('.');
  if (parts.length !== 3 || token.length > 5000) return null;
  let head, body;
  try {
    [head, body] = [json(parts[0]), json(parts[1])];
  } catch {
    return null;
  }
  const s = now / 1000;
  const valid =
    head.alg === 'RS256' &&
    body.aud === project &&
    body.iss === `https://securetoken.google.com/${project}` &&
    typeof body.exp === 'number' &&
    body.exp > s &&
    typeof body.iat === 'number' &&
    body.iat <= s + 60 &&
    typeof body.sub === 'string' &&
    body.sub.length > 0;
  if (!valid) return null;
  const jwk = (await keysOf(now)).find((k) => k.kid === head.kid);
  if (!jwk) return null;
  const alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  try {
    const key = await crypto.subtle.importKey('jwk', jwk, alg, false, ['verify']);
    const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    return (await crypto.subtle.verify(alg.name, key, bytes(parts[2]), signed)) ? (body.sub as string) : null;
  } catch {
    return null;
  }
}
