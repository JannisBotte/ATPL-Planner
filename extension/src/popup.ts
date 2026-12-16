import { clearDiag, getDiag, getPending, lastCapture } from './storage';

const when = (t?: string) => (t ? new Date(t).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '');

(async () => {
  const [last, pending, diag] = await Promise.all([lastCapture(), getPending(), getDiag()]);
  const line = (k: 'atplq' | 'freetas', label: string) => {
    const d = diag[k];
    const n = pending[k]?.stats?.length ?? 0;
    let state: string;
    if (!d) state = '<span class="warn">not opened yet</span> – log in and use the site as usual.';
    else if (last[k])
      state = `<span class="ok">read ${when(last[k])}</span>${n ? ` · ${n} topic${n === 1 ? '' : 's'} waiting for the planner` : ''}`;
    else
      state = `<span class="warn">opened ${when(d.lastVisit)}, no figures recognised yet.</span> Open a few pages with your statistics; if that doesn’t help, send the outline below.`;
    return `<p><b>${label}:</b> ${state}</p>`;
  };
  document.getElementById('status')!.innerHTML = line('atplq', 'ATPLQ') + line('freetas', 'FreeTAS');

  const outline = JSON.stringify(
    Object.fromEntries(
      Object.entries(diag).map(([k, d]) => [
        k,
        { pages: d!.pages, recognised: { fromData: d!.netRows, fromScreen: d!.domRows }, data: d!.shapes, screenLines: d!.lines },
      ]),
    ),
    null,
    1,
  );
  const box = document.getElementById('outline') as HTMLTextAreaElement;
  box.value = Object.keys(diag).length ? outline : '';
  document.getElementById('copy')!.addEventListener('click', async () => {
    await navigator.clipboard.writeText(box.value);
    (document.getElementById('copy') as HTMLButtonElement).textContent = 'Copied';
  });
  document.getElementById('clear')!.addEventListener('click', async () => {
    await clearDiag();
    box.value = '';
  });
})();
