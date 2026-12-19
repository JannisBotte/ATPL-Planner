/** The app's logo: an aircraft climbing out along its route, over the runway. Same drawing as public/logo.svg. */
export default function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="logo-sky" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1590b0" />
          <stop offset="1" stopColor="#0a3552" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="url(#logo-sky)" />
      <path d="M8 50h48" stroke="#fff" strokeOpacity=".3" strokeWidth="2" strokeLinecap="round" />
      <path d="M10 50 Q 22 48 30 36" fill="none" stroke="#fbbf24" strokeWidth="2.8" strokeLinecap="round" strokeDasharray="0.1 5.2" />
      <path
        fill="#fff"
        transform="translate(40 24) rotate(45) scale(1.05)"
        d="M0-15c1.6 0 2.2 1.8 2.2 3.6V-4l12.3 7.6v3.2L2.2 3v6.6l4.6 3.4v2.6L0 13.8l-6.8 1.8V13l4.6-3.4V3l-12.3 3.8V3.6L-2.2-4v-7.4C-2.2-13.2-1.6-15 0-15z"
      />
      {/* a Santa hat in the Christmas season (shown by CSS under html.xmas) */}
      <g className="xmas-hat" transform="rotate(-18 14 12)">
        <path d="M3 17 Q 12 -2 27 9 L 25 17 Z" fill="#dc2626" />
        <rect x="1" y="15" width="27" height="6" rx="3" fill="#fff" />
        <circle cx="28" cy="8" r="3.6" fill="#fff" />
      </g>
    </svg>
  );
}
