import { findSite } from './site';
import { clearDiag, getDiag, getPending, lastCapture, lastChecked } from './storage';
import { readingSummary } from './studyAnalytics';
import { ladderCounts } from '../../src/shared/ladder';
import { allBreakdowns, matchNotes, storedLadder } from './studyWatch';

const when = (t?: string) => (t ? new Date(t).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '');

(async () => {
  const [last, pending, diag, checked, readings, notes, ladder] = await Promise.all([
    lastCapture(),
    getPending(),
    getDiag(),
    lastChecked(),
    allBreakdowns(),
    matchNotes(),
    storedLadder(),
  ]);
  const ago = (t?: string) => {
    if (!t) return '';
    const m = Math.round((Date.now() - Date.parse(t)) / 60000);
    return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : when(t);
  };
  const line = (k: 'atplq' | 'freetas', label: string) => {
    const d = diag[k];
    const n = pending[k]?.stats?.length ?? 0;
    let state: string;
    if (!d) state = '<span class="warn">not opened yet</span> – log in and use the site as usual.';
    else if (last[k]) {
      const store = d.store;
      const extra = [
        n ? `${n} topic${n === 1 ? '' : 's'} waiting for the planner` : '',
        store
          ? store.status === 'read'
            ? `quiz history: ${store.records ?? 0} quizzes`
            : `<span class="warn">quiz history: ${store.status}</span>`
          : '',
        d.tests ? `${d.tests} test${d.tests === 1 ? '' : 's'} seen` : '',
      ].filter(Boolean);
      state = `<span class="ok">checked ${ago(checked[k] ?? d.lastVisit)}</span> · last new data ${when(last[k])}${extra.length ? ' · ' + extra.join(' · ') : ''}`;
    } else
      state = `<span class="warn">checked ${ago(checked[k] ?? d.lastVisit)}, nothing recognised yet${
        d.store && d.store.status !== 'read' ? ` (quiz history: ${d.store.status})` : ''
      }.</span> Use the site as usual; if that doesn’t help, send the outline below.`;
    return `<p><b>${label}:</b> ${state}</p>`;
  };
  const q = ladderCounts(ladder);
  const subs = readings.filter((r) => readingSummary(r).subtopics > 0).length;
  document.getElementById('status')!.innerHTML =
    line('atplq', 'ATPLQ') +
    line('freetas', 'FreeTAS') +
    `<p><b>Subtopics:</b> ${
      readings.length
        ? `Study analytics read for ${readings.length} test${readings.length === 1 ? '' : 's'}${subs < readings.length ? `, ${subs} with subtopics` : ''}.`
        : '<span class="warn">no Study analytics read yet</span>: open it during a test (the score at the bottom left).'
    }</p>` +
    (q.wrong + q.once + q.safe
      ? `<p><b>Questions once wrong:</b> ${q.wrong} still wrong · ${q.once} right on one day · ${q.safe} safe again.</p>`
      : '');

  const outline = JSON.stringify(
    Object.fromEntries(
      Object.entries(diag).map(([k, d]) => [
        k,
        {
          pages: d!.pages,
          loadedAgain: d!.again ?? [],
          checked: checked[k as 'atplq' | 'freetas'] ?? null,
          recognised: { fromData: d!.netRows, fromScreen: d!.domRows, tests: d!.tests ?? 0, fromBrowserStore: d!.store ?? null },
          data: d!.shapes,
          screenLines: d!.lines,
        },
      ]),
    ),
    null,
    1,
  );
  const box = document.getElementById('outline') as HTMLTextAreaElement;
  // Study analytics: what was read, and how the latest tests fared (figures and ids only)
  const studyOutline = JSON.stringify({ subtopics: { readings: readings.slice(0, 12).map(readingSummary), tests: notes } }, null, 1);
  box.value = Object.keys(diag).length || readings.length || notes.length ? `${studyOutline}\n${outline}` : '';
  document.getElementById('copy')!.addEventListener('click', async () => {
    await navigator.clipboard.writeText(box.value);
    (document.getElementById('copy') as HTMLButtonElement).textContent = 'Copied';
  });
  document.getElementById('clear')!.addEventListener('click', async () => {
    await clearDiag();
    box.value = '';
  });

  const now = document.getElementById('now') as HTMLButtonElement;
  now.addEventListener('click', async () => {
    now.disabled = true;
    now.textContent = 'Updating…';
    const r = (await chrome.runtime.sendMessage({ kind: 'refresh-banks' })) as { tabs?: number; woken?: number } | undefined;
    now.textContent = r?.tabs
      ? `Updated ${r.tabs} tab${r.tabs === 1 ? '' : 's'}${r.woken ? ` (${r.woken} woken from sleep)` : ''}`
      : 'No ATPLQ or FreeTAS tab open';
    window.setTimeout(() => location.reload(), 1500);
  });

  const refreshBox = document.getElementById('refresh') as HTMLInputElement;
  refreshBox.checked = (await chrome.storage.local.get('refresh')).refresh !== false;
  refreshBox.addEventListener('change', () => void chrome.storage.local.set({ refresh: refreshBox.checked }));

  // where the planner is, and a newer extension there?
  const site = await findSite();
  const mine = chrome.runtime.getManifest().version;
  if (site) {
    (document.getElementById('open') as HTMLAnchorElement).href = site.url;
    const latest = site.extension;
    const newer = (a: string, b: string) => {
      const x = a.split('.').map(Number);
      const y = b.split('.').map(Number);
      for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
      return false;
    };
    const el = document.getElementById('version')!;
    el.innerHTML =
      latest && newer(latest, mine)
        ? `<span class="warn">Version ${mine}: ${latest} is ready.</span> <a href="${site.url}atpl-planner-extension.zip">Download</a>, replace the folder’s contents and reload the extension.`
        : `Version ${mine}, up to date.`;
  } else {
    document.getElementById('version')!.textContent = `Version ${mine}`;
  }
})();
