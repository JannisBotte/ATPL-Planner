import type { ReactNode } from 'react';
import type { AircraftKind } from '../../engine/flights';

const Windows = ({ from, to, y, gap = 5 }: { from: number; to: number; y: number; gap?: number }) => (
  <line x1={from} x2={to} y1={y} y2={y} className="ac-win" strokeDasharray={`2 ${gap - 2}`} />
);
const Prop = ({ x, y, r }: { x: number; y: number; r: number }) => <ellipse cx={x} cy={y} rx="1.4" ry={r} className="ac-prop" />;

/** Side views drawn for this app, nose to the right, in a box of 120 × 48. */
const DRAWING: Record<AircraftKind, ReactNode> = {
  single: (
    <>
      <path className="ac-line" d="M66 34l-6 8M66 34l6 8M88 33l3 9" />
      <circle className="ac-dark" cx="59" cy="43" r="3.2" />
      <circle className="ac-dark" cx="73" cy="43" r="3.2" />
      <circle className="ac-dark" cx="91" cy="43" r="2.8" />
      <path className="ac-tail" d="M22 24 14 8h8l14 15z" />
      <path className="ac-body" d="M16 24c10-2 22-3 34-4l8-7h18l8 8c8 0 14 2 15 6 0 5-6 8-16 8H60c-14 0-32-5-44-11z" />
      <path className="ac-glass" d="M57 20l5-5h6v6zM71 15h4l6 6H71z" />
      <path className="ac-trim" d="M24 26c14 3 26 4 40 4h34" />
      <path className="ac-wing" d="M46 10h38c2 0 3 1 3 2s-1 2-3 2H48c-3 0-4-4-2-4z" />
      <path className="ac-line" d="M68 14 74 31" />
      <Prop x={101} y={27} r={12} />
    </>
  ),
  twin: (
    <>
      <path className="ac-tail" d="M16 23 10 6h9l14 16z" />
      <path className="ac-body" d="M10 24c10-3 24-4 38-4l9-6h16l12 7c12 1 24 4 25 8 0 3-10 5-24 5H52c-16 0-32-4-42-10z" />
      <path className="ac-glass" d="M56 20l4-4h5v5zM68 16h5l8 5H68z" />
      <path className="ac-trim" d="M20 26c14 3 26 4 38 4h48" />
      <path className="ac-wing" d="M50 30h26l-8 5H42z" />
      <path className="ac-engine" d="M54 29h26c5 0 8 2 8 4s-3 4-8 4H60c-5 0-9-5-6-8z" />
      <Prop x={89} y={33} r={10} />
    </>
  ),
  turboprop: (
    <>
      <path className="ac-tail" d="M12 23 6 4h10l14 17z" />
      <path className="ac-tail" d="M2 4h20v3H4z" />
      <path className="ac-body" d="M6 25c6-4 14-5 24-5h64c10 0 18 4 19 8 0 4-9 6-19 6H34c-12 0-22-3-28-9z" />
      <Windows from={36} to={90} y={25} />
      <path className="ac-glass" d="M99 22l7 3h-8z" />
      <path className="ac-trim" d="M14 29.500c8 1 14 1.500 24 1.500h70" />
      <path className="ac-wing" d="M44 16h32c3 0 4 3 1 3H42c-2 0-1-3 2-3z" />
      <path className="ac-engine" d="M54 16h24c4 0 7 2 7 4s-3 4-7 4H62c-4 0-10-4-8-8z" />
      <Prop x={86} y={20} r={11} />
    </>
  ),
  regional: (
    <>
      <path className="ac-tail" d="M12 22 4 4h11l14 17z" />
      <path className="ac-tail" d="M0 4h20v2.500H2z" />
      <path className="ac-body" d="M4 25c6-4 14-5 24-5h68c10 0 20 5 20 8 0 4-10 6-20 6H32c-12 0-22-4-28-9z" />
      <path className="ac-engine" d="M24 16h17c3 0 4 1.500 4 3.500S44 24 41 24H27c-4 0-6-6-3-8z" />
      <Windows from={50} to={94} y={25} />
      <path className="ac-glass" d="M101 22l7 3.500h-8z" />
      <path className="ac-trim" d="M12 30c8 1 14 1.500 24 1.500h76" />
      <path className="ac-wing" d="M54 30h20L52 41h-8z" />
    </>
  ),
  airliner: (
    <>
      <path className="ac-tail" d="M12 21 4 1h11l16 19z" />
      <path className="ac-body" d="M3 23c6-4 14-5 24-5h70c11 0 20 5 20 9s-10 7-20 7H30C18 34 8 30 3 23z" />
      <path className="ac-wing" d="M12 23 2 19h8l14 4z" />
      <Windows from={32} to={94} y={24} gap={4.5} />
      <path className="ac-glass" d="M101 21l8 4h-9z" />
      <path className="ac-trim" d="M10 29c8 1.500 14 2 24 2h80" />
      <path className="ac-engine" d="M56 34h15c3 0 4 2 4 4s-1 4-4 4H59c-4 0-6-7-3-8z" />
      <path className="ac-wing" d="M50 28h24L44 43h-8z" />
    </>
  ),
  longhaul: (
    <>
      <path className="ac-tail" d="M10 19 2 0h12l17 18z" />
      <path className="ac-body" d="M1 22c6-5 14-6 25-6h50c6 0 8-4 16-4 14 0 27 7 27 14 0 5-10 8-20 8H30C17 34 6 30 1 22z" />
      <path className="ac-wing" d="M11 22 0 17h9l15 5z" />
      <Windows from={30} to={104} y={24} gap={4} />
      <Windows from={84} to={98} y={17} gap={4} />
      <path className="ac-glass" d="M103 16l8 4h-9z" />
      <path className="ac-trim" d="M9 28.500c8 1.500 16 2 26 2h82" />
      <path className="ac-engine" d="M68 33h13c3 0 4 2 4 3.500S84 40 81 40H70c-4 0-5-6-2-7z" />
      <path className="ac-engine" d="M48 37h13c3 0 4 2 4 3.500S64 44 61 44H50c-4 0-5-6-2-7z" />
      <path className="ac-wing" d="M48 27h28L36 46h-9z" />
    </>
  ),
};

export default function Aircraft({ kind, className = '' }: { kind: AircraftKind; className?: string }) {
  return (
    <svg className={`aircraft ${className}`} viewBox="-4 -4 128 54" aria-hidden="true">
      {DRAWING[kind]}
    </svg>
  );
}
