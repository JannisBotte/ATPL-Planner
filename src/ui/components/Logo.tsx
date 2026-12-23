/** The app's logo: a tick that takes off, the plan done and the flight ahead. Same drawing as public/logo.svg. */
export default function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="logo-sky" x1="0" y1="0" x2=".6" y2="1">
          <stop offset="0" stopColor="#2273ea" />
          <stop offset="1" stopColor="#0a2a66" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="url(#logo-sky)" />
      <path
        d="M12.5 35.5 23.5 46.5 36.5 31.5"
        fill="none"
        stroke="#ffc53d"
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M53 12 29.5 22.5l9.6 3.6 3.9 10.4z" fill="#fff" stroke="#fff" strokeWidth="2.6" strokeLinejoin="round" />
      {/* a Santa hat in the Christmas season (shown by CSS under html.xmas) */}
      <g className="xmas-hat" transform="rotate(-18 14 12)">
        <path d="M3 17 Q 12 -2 27 9 L 25 17 Z" fill="#dc2626" />
        <rect x="1" y="15" width="27" height="6" rx="3" fill="#fff" />
        <circle cx="28" cy="8" r="3.6" fill="#fff" />
      </g>
    </svg>
  );
}
