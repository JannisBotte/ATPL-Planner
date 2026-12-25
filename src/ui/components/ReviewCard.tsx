import SetCard from './SetCard';
import { useState } from 'react';
import { REVIEW_PRESETS, reviewConfig, validIntervals } from '../../domain/defaults';
import type { ReviewPreset, ReviewSettings, Settings } from '../../domain/types';

const PRESETS: { id: ReviewPreset; label: string; hint: string }[] = [
  { id: 'gentle', label: 'Gentle', hint: 'fewer reviews, longer gaps' },
  { id: 'standard', label: 'Standard', hint: 'a good balance' },
  { id: 'intense', label: 'Intense', hint: 'short gaps, many reviews' },
];
const days = (xs: number[]) => `${xs.join(', ')} days`;
const range = (from: number, to: number, step: number) => Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);

/** Settings for spaced repetition: a preset, three choices and own gaps under Advanced. */
export default function ReviewCard({ settings, onChange }: { settings: Settings; onChange: (p: Partial<Settings>) => void }) {
  const cfg = reviewConfig(settings);
  const set = (p: Partial<ReviewSettings>) => onChange({ review: { ...settings.review, preset: cfg.preset, ...p } });
  const [own, setOwn] = useState(cfg.custom ? cfg.intervals.join(', ') : '');
  const [msg, setMsg] = useState('');

  const saveOwn = () => {
    const xs = own
      .split(/[\s,;]+/)
      .filter(Boolean)
      .map(Number);
    if (!validIntervals(xs))
      return setMsg('Enter 3 to 8 whole numbers of days (1-90), each larger than the one before, e.g. 1, 3, 7, 14, 30.');
    set({ intervals: xs });
    setMsg('Saved. Your own gaps are used instead of the preset.');
  };

  return (
    <SetCard
      id="set-reviews"
      title="Reviews"
      now={cfg.custom ? 'own gaps' : PRESETS.find((p) => p.id === cfg.preset)?.label}
      className="review-card"
    >
      <p className="sm mut" style={{ maxWidth: '75ch' }}>
        Every topic you practise comes back as a review. Each time you pass, the next review comes later; after a weak score it comes
        sooner. Pick how often, the rest is optional.
      </p>

      <div className="field">
        <span className="lbl">How often</span>
        <div className="seg presets" role="group" aria-label="How often">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={!cfg.custom && cfg.preset === p.id}
              onClick={() => {
                set({ preset: p.id, intervals: undefined });
                setOwn('');
                setMsg('');
              }}
            >
              <b>{p.label}</b>
              <span className="sm">{p.hint}</span>
            </button>
          ))}
        </div>
        <p className="sm">
          Gaps between reviews: <b>{days(cfg.intervals)}</b>
          {cfg.custom ? ' (your own)' : ''}.
        </p>
      </div>

      <div className="grid">
        <label className="f">
          Move on from
          <select value={cfg.keepMark} onChange={(e) => set({ keepMark: +e.target.value })}>
            {range(60, 90, 5).map((v) => (
              <option key={v} value={v}>
                {v} %{v === 75 ? ' (exam pass mark)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="f">
          After a weak score
          <select value={cfg.afterMiss} onChange={(e) => set({ afterMiss: e.target.value as 'back' | 'restart' })}>
            <option value="back">Go back one step</option>
            <option value="restart">Start again from the first gap</option>
          </select>
        </label>
        <label className="f">
          Most of the day for reviews
          <select value={Math.round(cfg.share * 100)} onChange={(e) => set({ share: +e.target.value / 100 })}>
            {range(20, 70, 5).map((v) => (
              <option key={v} value={v}>
                {v} %{v === 45 ? ' (default)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="chk">
        <input type="checkbox" checked={cfg.beforeExams} onChange={(e) => set({ beforeExams: e.target.checked })} />
        Shorter gaps before a PT or the LBA, so every topic of the subject comes back in time
      </label>

      <details>
        <summary>Advanced: your own gaps</summary>
        <div className="row" style={{ marginTop: 8, alignItems: 'end' }}>
          <label className="f grow">
            Gaps in days, separated by commas
            <input
              inputMode="numeric"
              value={own}
              placeholder={REVIEW_PRESETS[cfg.preset].join(', ')}
              onChange={(e) => {
                setOwn(e.target.value);
                setMsg('');
              }}
            />
          </label>
          <button type="button" onClick={saveOwn} disabled={!own.trim()}>
            Use these gaps
          </button>
          {cfg.custom && (
            <button
              type="button"
              className="ghost"
              onClick={() => {
                set({ intervals: undefined });
                setOwn('');
                setMsg('Back to the preset.');
              }}
            >
              Back to the preset
            </button>
          )}
        </div>
        {msg && (
          <p className="sm" role="status">
            {msg}
          </p>
        )}
        <p className="sm mut">
          With a score 10 points above the mark a topic skips a step, and a pass that came late moves one step extra. Practice long before a
          review is due keeps the topic where it is.
        </p>
      </details>
    </SetCard>
  );
}
