/**
 * Reading statistics from the data a bank's web app loads (JSON from its own requests).
 * Generic, because the real response shapes are not known yet: it walks the data and takes every
 * object that names a syllabus topic or subtopic (by EASA code, by split subject/topic numbers or by
 * its exact title) and carries counts such as total / answered / correct.
 */
import { SUBJECT, SUBJECTS, subtopicById, topicById } from '../../src/domain/syllabus';
import type { SubjectCode } from '../../src/domain/types';
import { findSubject } from '../../src/import/lessonMatch';
import type { StatRow } from '../../src/shared/schema';
import { idFromCode } from './parse';

type Obj = Record<string, unknown>;
type Ref = { subject: SubjectCode; id: string };

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Title → topic and subtopic ids carrying it (titles like "General" repeat across subjects). */
const TITLES = new Map<string, Ref[]>();
for (const s of SUBJECTS)
  for (const t of s.topics) {
    for (const [title, id] of [[t.title, t.id], ...t.subtopics.map((x) => [x.title, x.id] as const)]) {
      const k = norm(title);
      if (k.length < 4) continue;
      TITLES.set(k, [...(TITLES.get(k) ?? []), { subject: s.code, id }]);
    }
  }

const LABEL_KEY = /^(code|id|key|ref|lo|number|no|name|title|label|text|caption|topic|subtopic|chapter|category|subject|path|slug)/i;
const TOTAL =
  /^(total|count|questions?|question_?count|questions?_?total|total_?questions?|num_?questions?|n_?questions?|available|size|all)$/i;
const SEEN =
  /^(answered|seen|done|attempted|completed|practi[sc]ed|used|solved|answered_?count|questions?_?answered|total_?answered|num_?answered|seen_?count|progress_?count)$/i;
const UNSEEN = /^(unseen|unanswered|remaining|not_?answered|not_?seen|new|open)(_?count|_?questions?)?$/i;
const CORRECT = /^(correct|right|correct_?count|num_?correct|correct_?answers?|right_?answers?)$/i;
const WRONG = /^(wrong|incorrect|false|wrong_?count|num_?wrong|incorrect_?count|wrong_?answers?|mistakes|errors)$/i;
const PCT = /^(percent|percentage|pct|score|accuracy|success_?rate|correct_?(rate|percent|percentage|pct|ratio)|rate|ratio|average)$/i;

function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && /^\s*\d+(?:[.,]\d+)?\s*%?\s*$/.test(v)) return parseFloat(v.replace(',', '.'));
  return undefined;
}

function pick(o: Obj, re: RegExp): number | undefined {
  for (const [k, v] of Object.entries(o))
    if (re.test(k.replace(/([a-z])([A-Z])/g, '$1_$2'))) {
      const n = num(v);
      if (n != null) return n;
    }
  return undefined;
}

/** A syllabus ref from one string: an EASA code, or an exact topic/subtopic title. */
export function refFromText(text: string, subject?: SubjectCode): Ref | null {
  const c = idFromCode(text);
  if (c) return c;
  const hits = TITLES.get(norm(text));
  if (!hits) return null;
  const inSubject = subject ? hits.filter((h) => h.subject === subject) : hits;
  return inSubject.length === 1 ? inSubject[0] : null;
}

/** Subject code carried by an object, from its strings or a "subject"-like field. */
function subjectOf(o: Obj): SubjectCode | undefined {
  for (const [k, v] of Object.entries(o)) {
    if (typeof v !== 'string' && typeof v !== 'number') continue;
    const s = String(v);
    if (/subject|module|course/i.test(k) || LABEL_KEY.test(k)) {
      if (/^\s*0?\d{2}\s*$/.test(s)) {
        const code = ('0' + s.trim()).slice(-3);
        const alias: Record<string, SubjectCode> = { '071': '070', '091': '090', '092': '090' };
        const c = (alias[code] ?? code) as SubjectCode;
        if (SUBJECT[c]) return c;
      }
      if (s.length <= 80) {
        const f = findSubject(s);
        if (f && /subject|module|course|name|title|label/i.test(k)) return f;
      }
    }
  }
  return undefined;
}

/** The topic or subtopic an object stands for, if any. */
function refOf(o: Obj, subject?: SubjectCode): Ref | null {
  // label-like fields first, then any short string
  const strings = Object.entries(o).filter(([, v]) => typeof v === 'string' && (v as string).length <= 120) as [string, string][];
  strings.sort((a, b) => Number(LABEL_KEY.test(b[0])) - Number(LABEL_KEY.test(a[0])));
  for (const [, v] of strings) {
    const r = refFromText(v, subject);
    if (r) return r;
  }
  // split numbering: { subject: '050', topic: 9, subtopic: 1 }
  if (subject) {
    const t = pick(o, /^(topic|chapter)(_?(no|number|nr|code|id))?$/i);
    const st = pick(o, /^(sub_?topic|section)(_?(no|number|nr|code|id))?$/i);
    if (t != null && t < 100) {
      const tid = `${subject}-${String(t).padStart(2, '0')}`;
      const sid = st != null && st < 100 ? `${tid}-${String(st).padStart(2, '0')}` : '';
      if (sid && subtopicById(sid)) return { subject, id: sid };
      if (topicById(tid)) return { subject, id: tid };
    }
  }
  return null;
}

/** Counts in an object (or one level down, e.g. { stats: { total, answered } }). */
function countsOf(o: Obj): Omit<StatRow, 'subject' | 'id'> | null {
  const read = (x: Obj) => {
    const total = pick(x, TOTAL);
    let seen = pick(x, SEEN);
    const unseen = pick(x, UNSEEN);
    const correct = pick(x, CORRECT);
    const wrong = pick(x, WRONG);
    let pct = pick(x, PCT);
    if (seen == null && unseen != null && total != null) seen = total - unseen;
    if (seen == null && correct != null && wrong != null) seen = correct + wrong;
    if (total == null || seen == null || !(total > 0) || seen < 0 || seen > total) return null;
    if (pct != null && pct <= 1 && !Number.isInteger(pct)) pct *= 100;
    if (pct == null && correct != null && seen > 0) pct = (correct / seen) * 100;
    const row: Omit<StatRow, 'subject' | 'id'> = { total: Math.round(total), seen: Math.round(seen) };
    if (pct != null && pct >= 0 && pct <= 100) row.correctPct = Math.round(pct * 10) / 10;
    if (wrong != null) row.wrongOpen = Math.round(wrong);
    return row;
  };
  const own = read(o);
  if (own) return own;
  for (const v of Object.values(o))
    if (isObj(v)) {
      const r = read(v);
      if (r) return r;
    }
  return null;
}

const FS_KEYS = new Set([
  'stringValue',
  'integerValue',
  'doubleValue',
  'booleanValue',
  'nullValue',
  'timestampValue',
  'mapValue',
  'arrayValue',
  'referenceValue',
  'geoPointValue',
  'bytesValue',
]);

/**
 * Firestore (used by FreeTAS) sends typed values: { fields: { total: { integerValue: '12' } } }.
 * This turns them into plain data so the walker sees { total: 12 }.
 */
export function unwrapFirestore(v: unknown, depth = 0): unknown {
  if (depth > 40 || v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => unwrapFirestore(x, depth + 1));
  const o = v as Obj;
  const keys = Object.keys(o);
  if (keys.length === 1 && FS_KEYS.has(keys[0])) {
    const x = o[keys[0]];
    switch (keys[0]) {
      case 'integerValue':
      case 'doubleValue':
        return Number(x);
      case 'nullValue':
        return null;
      case 'mapValue':
        return unwrapFirestore((x as Obj)?.fields ?? {}, depth + 1);
      case 'arrayValue':
        return unwrapFirestore((x as Obj)?.values ?? [], depth + 1);
      default:
        return x;
    }
  }
  // a document: { name: 'projects/…/documents/…', fields: {…} }
  if (isObj(o.fields) && typeof o.name === 'string' && o.name.includes('/documents/'))
    return { ...(unwrapFirestore(o.fields, depth + 1) as Obj), _doc: o.name.split('/').slice(-2).join('/') };
  const out: Obj = {};
  for (const k of keys) out[k] = unwrapFirestore(o[k], depth + 1);
  return out;
}

export function statsFromJson(raw: unknown): StatRow[] {
  const data = unwrapFirestore(raw);
  const out = new Map<string, StatRow>();
  const seen = new Set<unknown>();
  let budget = 50_000;
  const walk = (v: unknown, subject: SubjectCode | undefined, inherited: Ref | null, depth: number) => {
    if (depth > 14 || --budget < 0 || v === null || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) {
      for (const x of v) walk(x, subject, null, depth + 1);
      return;
    }
    const o = v as Obj;
    const subj = subjectOf(o) ?? subject;
    const own = refOf(o, subj);
    const ref = own ?? inherited;
    if (ref) {
      const c = countsOf(o);
      if (c && !out.has(ref.id)) out.set(ref.id, { subject: ref.subject, id: ref.id, ...c });
    }
    for (const [k, x] of Object.entries(o)) {
      // maps keyed by code or title: { "050-09-01": { total, answered } }
      const keyRef = isObj(x) ? refFromText(k, subj) : null;
      walk(x, keyRef?.subject ?? subj, keyRef ?? (own && isObj(x) ? own : null), depth + 1);
    }
  };
  walk(data, undefined, null, 0);
  return [...out.values()];
}

/** Keys that look like ids, e-mails or free text are hidden; syllabus codes and plain field names stay. */
const safeKey = (k: string) =>
  idFromCode(k) || TITLES.has(norm(k)) ? k : /^[A-Za-z_][A-Za-z_.-]{0,39}$/.test(k) || /^\d{1,3}$/.test(k) ? k : '(key)';

/**
 * The structure of a response without its values: keys and types, arrays shortened to their first
 * item. Strings that are syllabus codes stay, everything else becomes "text", so the outline can be
 * shared to teach the reader a site's layout without passing on personal data.
 */
export function shapeOf(raw: unknown, depth = 0): unknown {
  const v = depth ? raw : unwrapFirestore(raw);
  if (depth > 8) return '…';
  if (Array.isArray(v)) {
    if (!v.length) return [];
    // the item with the most in it stands for all (streams start with empty "noop" frames)
    let best = v[0];
    let size = -1;
    for (const x of v.slice(0, 50)) {
      const n = JSON.stringify(x)?.length ?? 0;
      if (n > size) [best, size] = [x, n];
    }
    return [shapeOf(best, depth + 1), `(${v.length} items)`];
  }
  if (isObj(v)) {
    const out: Obj = {};
    for (const [k, x] of Object.entries(v).slice(0, 40)) out[safeKey(k)] = shapeOf(x, depth + 1);
    return out;
  }
  if (typeof v === 'string') return idFromCode(v) || TITLES.has(norm(v)) ? v : 'text';
  if (typeof v === 'number') return 'number';
  return typeof v;
}
