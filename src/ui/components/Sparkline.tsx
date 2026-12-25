import { addDays, daysBetween, fmtDate } from '../../domain/dates';
import { PASS_MARK } from '../../domain/syllabus';
import type { ScoreTrend } from '../../engine/insights';

const W = 320;
const H = 84;
const PAD = 6;

/** Your score over time as a small line, the pass mark dashed and exam scores as diamonds. No library: plain SVG. */
export default function Sparkline({ trend, label }: { trend: ScoreTrend; label: string }) {
  // from the first point (at least two weeks back), so a few points do not crowd at the right
  const dates = [...trend.points.map((p) => p.date), ...trend.exams.map((e) => e.date)].sort();
  const first = dates[0] && dates[0] < addDays(trend.to, -14) ? dates[0] : addDays(trend.to, -14);
  const start = first > trend.from ? addDays(first, -1) : trend.from;
  const span = Math.max(1, daysBetween(start, trend.to));
  const all = [...trend.points.map((p) => p.pct), ...trend.exams.map((e) => e.pct)];
  const lo = Math.max(0, Math.min(50, ...all) - 5);
  const x = (d: string) => PAD + ((W - 2 * PAD) * daysBetween(start, d)) / span;
  const y = (v: number) => PAD + ((H - 2 * PAD - 10) * (100 - v)) / (100 - lo);
  const line = trend.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.pct).toFixed(1)}`).join(' ');
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <line className="spark-pass" x1={PAD} x2={W - PAD} y1={y(PASS_MARK)} y2={y(PASS_MARK)} />
      {trend.points.length > 1 && <path className="spark-line" d={line} />}
      {trend.points.map((p) => (
        <circle key={p.date} className={`spark-pt${p.pct < PASS_MARK ? ' low' : ''}`} cx={x(p.date)} cy={y(p.pct)} r={3}>
          <title>{`${fmtDate(p.date)}: ${p.pct} % on ${p.questions} questions`}</title>
        </circle>
      ))}
      <text className="spark-pass-t" x={PAD} y={H - 4}>
        {fmtDate(start, { day: 'numeric', month: 'short' })}
      </text>
      {/* what the dashed line is, below, where no result covers it */}
      <line className="spark-pass" x1={W / 2 - 42} x2={W / 2 - 26} y1={H - 8} y2={H - 8} />
      <text className="spark-pass-t" x={W / 2 - 21} y={H - 4}>
        pass {PASS_MARK} %
      </text>
      <text className="spark-pass-t" x={W - PAD} y={H - 4} textAnchor="end">
        today
      </text>
      {trend.exams.map((e) => (
        <rect
          key={e.date + e.name}
          className="spark-exam"
          x={x(e.date) - 4}
          y={y(e.pct) - 4}
          width={8}
          height={8}
          transform={`rotate(45 ${x(e.date)} ${y(e.pct)})`}
        >
          <title>{`${e.name}, ${fmtDate(e.date)}: ${e.pct} %`}</title>
        </rect>
      ))}
    </svg>
  );
}
