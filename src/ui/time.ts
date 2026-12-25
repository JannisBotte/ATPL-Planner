/** "just now", "5 min ago", "3 h ago", or the date. */
export const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

/** Time for one question, to the nearest 5 seconds: "55 s", "1 min 25 s". */
export const perQuestion = (minutes: number) => {
  const s = Math.max(5, Math.round((minutes * 60) / 5) * 5);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
};
