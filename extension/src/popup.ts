import { getPending, lastCapture } from './storage';

(async () => {
  const [last, pending] = await Promise.all([lastCapture(), getPending()]);
  const line = (k: 'atplq' | 'freetas', label: string) => {
    const t = last[k];
    const n = pending[k]?.stats?.length ?? 0;
    return `<p><b>${label}:</b> ${t ? `read ${new Date(t).toLocaleString('en-GB')}` : 'not read yet'}${n ? ` · ${n} rows waiting for the planner` : ''}</p>`;
  };
  document.getElementById('status')!.innerHTML = line('atplq', 'ATPLQ') + line('freetas', 'FreeTAS');
})();
