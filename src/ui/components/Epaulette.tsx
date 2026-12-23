import { RANKS } from '../../engine/momentum';

/** Gold stripes on the shoulder board, as on an airline uniform: one for the first ranks, four for Captain. */
const stripesOf = (level: number) => (level >= RANKS.length ? 4 : level >= 9 ? 3 : level >= 6 ? 2 : 1);

/** The rank's shoulder board: navy, a gold button and its stripes. */
export default function Epaulette({ level }: { level: number }) {
  return (
    <svg className="mo-epaulette" viewBox="0 0 44 72" aria-hidden="true">
      <path className="board" d="M6 14 L22 3 L38 14 V66 a3 3 0 0 1-3 3 H9 a3 3 0 0 1-3-3 Z" />
      <circle className="gold" cx="22" cy="14" r="3.2" />
      {Array.from({ length: stripesOf(level) }, (_, i) => (
        <rect key={i} className="gold" x="9" y={60 - i * 7} width="26" height="4" rx="0.6" />
      ))}
    </svg>
  );
}
