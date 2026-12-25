import type { SubjectCode } from '../../domain/types';

/** A small line icon per subject (24×24), drawn for this app. Decoration only: the subject's name always stands next to it. */
const PATHS: Record<SubjectCode, string> = {
  // scales
  '010': 'M12 4v16M8 20h8M5 7h14M5 7l-3 6a3 3 0 0 0 6 0zM19 7l-3 6a3 3 0 0 0 6 0z',
  // engine fan
  '021':
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 10c0-3 1-5 3-6.4M14 12c3 0 5 1 6.4 3M12 14c0 3-1 5-3 6.4M10 12c-3 0-5-1-6.4-3',
  // attitude indicator
  '022': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3.5 14.5h5l3.5-3 3.5 3h5M12 5.5v2',
  // weight
  '031': 'M6.5 9h11L21 20H3zM12 9a2.7 2.7 0 1 0 0-5.4A2.7 2.7 0 0 0 12 9z',
  // climb from a runway
  '032': 'M3 20h18M4 15L19 6M13.5 5.5L19 6l-2 5.2',
  // route with two waypoints
  '033': 'M5 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 19h8a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h8',
  // heart with a pulse
  '040': 'M12 20.5C6 16.5 3 13 3 9.3A4.7 4.7 0 0 1 12 7.5a4.7 4.7 0 0 1 9 1.8c0 3.7-3 7.2-9 11.2zM6.5 12.5H9l1.5-2.5 2.5 4.5 1.5-2h3',
  // rain cloud
  '050': 'M7 15a4.5 4.5 0 1 1 .8-8.9A5.5 5.5 0 0 1 18.3 8 3.5 3.5 0 0 1 18 15zM8.5 18.5l-1 2.5M13 18.5l-1 2.5M17.5 18.5l-1 2.5',
  // compass
  '061': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.8 8.2l-2.3 5.3-5.3 2.3 2.3-5.3z',
  // beacon
  '062':
    'M12 11v10M8.5 21h7M12 11a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4zM8 14a6 6 0 0 1 0-8.4M16 5.6A6 6 0 0 1 16 14M5 17A10.5 10.5 0 0 1 5 3M19 3a10.5 10.5 0 0 1 0 14',
  // checklist
  '070': 'M9 3.5h6v3.5H9zM9 5H5.5v16h13V5H15M9 12h6M9 16h4',
  // aerofoil in the airflow
  '081': 'M2.5 15c2-5.5 9-6.5 19 0-6 1.5-15 2-19 0zM3 8c5-3.5 11-3.5 17.5 1M6 20h12',
  // microphone
  '090': 'M12 14.5a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5.5a3 3 0 0 0 3 3zM6 11.5a6 6 0 0 0 12 0M12 17.5V21M9 21h6',
};

export default function SubjectIcon({ code, className = '' }: { code: SubjectCode; className?: string }) {
  return (
    <svg
      className={`subj-icon ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[code]} />
    </svg>
  );
}
