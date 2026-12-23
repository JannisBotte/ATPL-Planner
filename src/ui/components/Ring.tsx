import type { ReactNode } from 'react';

/** A share as a ring, with anything in its middle. Colours by CSS: `.ring-track`, `.ring-fill`. */
export default function Ring({
  value,
  size = 64,
  width = 7,
  mark,
  parts = 1,
  children,
}: {
  /** 0 to 1. */
  value: number;
  size?: number;
  width?: number;
  /** A small line across the ring at this share, such as the pass mark. */
  mark?: number;
  /** Splits the ring into this many pieces with gaps, such as one for each set. */
  parts?: number;
  children?: ReactNode;
}) {
  const r = (size - width) / 2;
  const len = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <span className="ring" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`} fill="none" strokeWidth={width}>
          {parts > 1 ? (
            Array.from({ length: parts }, (_, i) => {
              // the round ends reach half the width further on each side
              const gap = width + 4;
              return (
                <circle
                  key={i}
                  className={i < Math.round(v * parts) ? 'ring-fill' : 'ring-track'}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  strokeLinecap="round"
                  strokeDasharray={`${Math.max(0.1, len / parts - gap)} ${len}`}
                  strokeDashoffset={-((i * len) / parts + gap / 2)}
                />
              );
            })
          ) : (
            <>
              <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} />
              {v > 0 && (
                <circle
                  className="ring-fill"
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  strokeLinecap="round"
                  strokeDasharray={`${v * len} ${len}`}
                />
              )}
            </>
          )}
          {mark != null && (
            <circle
              className="ring-mark"
              cx={size / 2}
              cy={size / 2}
              r={r}
              strokeDasharray={`2 ${len}`}
              strokeDashoffset={-mark * len + 1}
            />
          )}
        </g>
      </svg>
      <span className="ring-in">{children}</span>
    </span>
  );
}
