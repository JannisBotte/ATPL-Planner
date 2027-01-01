/**
 * A set handed from the planner to the Safari bookmark "ATPL Prepare" on iPad and iPhone: copied as one line of text,
 * pasted on ATPLQ's New Test page. Only what the form needs; checked before use.
 */
import type { PreparedSet } from './schema';

const HEAD = 'ATPLP1:';

const b64url = (s: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(s)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const unb64url = (s: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

export const encodeSet = (set: PreparedSet): string => HEAD + b64url(JSON.stringify(set));

const ID = /^\d{3}-\d{2}(-\d{2})?$/;
const short = (v: unknown, n: number) => typeof v === 'string' && v.length <= n;

/** The set in a pasted text, or null when the text holds none (or anything odd). */
export function decodeSet(text: string): PreparedSet | null {
  const t = text.trim();
  if (!t.startsWith(HEAD) || t.length > 4000) return null;
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(unb64url(t.slice(HEAD.length).replace(/\s+/g, '')));
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object') return null;
  const ids = (x: unknown) => Array.isArray(x) && x.length <= 40 && x.every((i) => typeof i === 'string' && ID.test(i));
  const ok =
    v.bank === 'atplq' &&
    typeof v.subject === 'string' &&
    /^\d{3}$/.test(v.subject) &&
    ids(v.topics) &&
    (v.subtopics === undefined || ids(v.subtopics)) &&
    Number.isInteger(v.questions) &&
    (v.questions as number) >= 0 &&
    (v.questions as number) <= 2000 &&
    short(v.progress, 40) &&
    (v.bookmarks === undefined || (Array.isArray(v.bookmarks) && v.bookmarks.length <= 10 && v.bookmarks.every((c) => short(c, 60)))) &&
    typeof v.realExam === 'boolean' &&
    (v.countries === undefined || (Array.isArray(v.countries) && v.countries.length <= 10 && v.countries.every((c) => short(c, 60)))) &&
    (v.kind === 'study' || v.kind === 'exam') &&
    short(v.label, 200) &&
    typeof v.at === 'number';
  if (!ok) return null;
  return {
    bank: 'atplq',
    subject: v.subject as string,
    topics: v.topics as string[],
    ...(v.subtopics ? { subtopics: v.subtopics as string[] } : {}),
    questions: v.questions as number,
    progress: v.progress as string,
    ...(v.bookmarks ? { bookmarks: v.bookmarks as string[] } : {}),
    realExam: v.realExam as boolean,
    ...(v.countries ? { countries: v.countries as string[] } : {}),
    kind: v.kind as 'study' | 'exam',
    label: v.label as string,
    at: v.at as number,
  };
}
