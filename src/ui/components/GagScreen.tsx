import { useEffect, useState } from 'react';
import { today } from '../../domain/dates';
import { gagFor, type Gag } from '../../engine/gags';
import { useStore } from '../../store/useStore';

const SHOW_MS = 5200;
/** More new results at once than this are a sync or a first import, not a set just done. */
const MAX_NEW = 6;
const KEY = 'atplPlanner.gags';

/** Whether a joke is new today, for the subject it is about; then it counts as told. */
function fresh(id: string): boolean {
  const t = today();
  let told: { date?: string; ids?: string[] } = {};
  try {
    told = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    // start again
  }
  const ids = told.date === t && Array.isArray(told.ids) ? told.ids : [];
  if (ids.includes(id)) return false;
  localStorage.setItem(KEY, JSON.stringify({ date: t, ids: [...ids, id] }));
  return true;
}

const PINS = [
  [0, 0],
  [1, -1],
  [1, 1],
  [2, -2],
  [2, 0],
  [2, 2],
];

function Lane({ pins }: { pins: number }) {
  return (
    <svg className={`gag-lane${pins ? '' : ' gutter'}`} viewBox="0 0 150 56" aria-hidden="true">
      <path className="lane" d="M4 44h142" />
      {PINS.map(([row, side], i) => (
        <g key={i} transform={`translate(${96 + row * 15 + side * 2} ${43 + side * 2.5})`}>
          <path
            className={`pin${i < pins ? ' down' : pins ? ' wobble' : ''}`}
            style={{ animationDelay: `${640 + row * 90}ms` }}
            d="M-4 0c-2-6-1-9 1-13-1.5-3-1-7 3-7s4.5 4 3 7c2 4 3 7 1 13z"
          />
        </g>
      ))}
      <circle className="ball" cx="10" cy="36" r="8" />
    </svg>
  );
}

/** The little screen that comes down when a result just saved or read holds a number worth a joke. */
export default function GagScreen() {
  const [gag, setGag] = useState<Gag | null>(null);
  useEffect(
    () =>
      useStore.subscribe((now, old) => {
        if (now.logs === old.logs || now.settings.motivation?.game === false) return;
        const had = new Set(old.logs.map((l) => l.id));
        const all = now.logs.filter((l) => !had.has(l.id));
        const added = all.filter((l) => l.date === today());
        if (!old.logs.length || !added.length || all.length > MAX_NEW) return;
        const g = gagFor(
          added,
          old.logs.reduce((a, l) => a + l.questions, 0),
        );
        if (g && fresh(`${g.id}:${added[0].subject}`)) setGag(g);
      }),
    [],
  );
  useEffect(() => {
    if (!gag) return;
    const t = setTimeout(() => setGag(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [gag]);
  return (
    <div className="gag-wrap" role="status">
      {gag && (
        <button key={gag.id} type="button" className="gag" onClick={() => setGag(null)} title="Close">
          {gag.pins != null && <Lane pins={gag.pins} />}
          <b className={`gag-title${gag.seesaw ? ' seesaw' : ''}`}>
            {gag.seesaw ? [...gag.title].map((c, i) => <span key={i}>{c}</span>) : gag.title}
          </b>
          <span className="gag-text">{gag.text}</span>
        </button>
      )}
    </div>
  );
}
