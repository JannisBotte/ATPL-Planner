/**
 * The planner's data as it is kept in a user's account: one Firestore document per user, holding the
 * whole state gzip-compressed (a year of results stays far below Firestore's 1 MB per document).
 */
import type { PlannerState } from '../domain/types';
import { exportState, importState } from '../import/jsonBackup';

/** What the account's document holds. */
export interface CloudDoc {
  /** Format of `data`. */
  v: 1;
  /** gzip of the backup JSON, base64. */
  data: string;
  /** The state's own updatedAt. */
  updatedAt: string;
  /** When this copy was written (ISO): tells a device whether it has seen it. */
  writtenAt: string;
}

/** Firestore's limit is 1 MiB per document; keep room for the field names. */
export const MAX_DATA = 1_000_000;

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

const toB64 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const zipText = async (text: string) => toB64(await pipe(new TextEncoder().encode(text), new CompressionStream('gzip')));
export const unzipText = async (data: string) => new TextDecoder().decode(await pipe(fromB64(data), new DecompressionStream('gzip')));

export async function packState(state: PlannerState, now = new Date()): Promise<CloudDoc> {
  const data = await zipText(exportState(state));
  if (data.length > MAX_DATA) throw new Error('Your planner data is too large for the account. Export a backup and remove old results.');
  return { v: 1, data, updatedAt: state.updatedAt, writtenAt: now.toISOString() };
}

export async function unpackState(doc: unknown): Promise<PlannerState | null> {
  if (!doc || typeof doc !== 'object') return null;
  const d = doc as Partial<CloudDoc>;
  if (d.v !== 1 || typeof d.data !== 'string') throw new Error('The account holds data from a newer planner: reload the page.');
  return importState(await unzipText(d.data));
}
