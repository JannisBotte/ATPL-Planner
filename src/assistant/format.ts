/** An answer as pieces the planner can show: text, bold, code and links to its own pages. Nothing else becomes markup. */
import { LINKS } from './prompt';

export type Piece = { t: 'text' | 'bold'; v: string } | { t: 'link'; v: string; to: string };
export type Block = { t: 'p'; line: Piece[] } | { t: 'list'; ordered: boolean; start: number; items: Piece[][] };

export function pieces(s: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const m of s.matchAll(/\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]*)\)|`([^`]+)`/g)) {
    if (m.index > at) out.push({ t: 'text', v: s.slice(at, m.index) });
    if (m[2] !== undefined) {
      const to = m[3].replace(/^#/, '');
      out.push(Object.hasOwn(LINKS, to) ? { t: 'link', v: m[2].replace(/\*/g, ''), to } : { t: 'text', v: m[2] });
    } else out.push({ t: 'bold', v: m[1] ?? m[4] });
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push({ t: 'text', v: s.slice(at) });
  return out;
}

export function blocks(answer: string): Block[] {
  const out: Block[] = [];
  for (const raw of answer.split('\n')) {
    const line = raw.trim().replace(/^#+\s*/, '');
    if (!line) continue;
    const item = /^(?:([-*•])|(\d+)[.)])\s+(.*)$/.exec(line);
    if (!item) {
      out.push({ t: 'p', line: pieces(line) });
      continue;
    }
    const ordered = !!item[2];
    const last = out[out.length - 1];
    if (last?.t === 'list' && last.ordered === ordered) last.items.push(pieces(item[3]));
    else out.push({ t: 'list', ordered, start: Number(item[2] ?? 1), items: [pieces(item[3])] });
  }
  return out;
}
