import { useEffect, useState } from 'react';
import { MESSAGE_TYPE } from '../../shared/schema';
import { usePending, useStore } from '../../store/useStore';
import { BANK_LABEL } from '../labels';
import { useExtensionInfo } from '../version';
import Icon from './Icon';
import { ago } from '../time';

/** Fresh, getting old or not read: the dot in front of a bank's name. */
type Fresh = 'ok' | 'old' | 'none';

/**
 * How fresh the figures from ATPLQ and FreeTAS are, as a small "data link" in the head of Today: a dot per bank
 * (green fresh, amber getting old, grey not read), the time on hover or tap, and a button that has the extension
 * look at every open bank tab again at once. Shown only where the extension runs.
 */
export default function BankStatus() {
  const ext = useExtensionInfo((s) => s.version);
  const safari = useExtensionInfo((s) => s.safari);
  const checked = useExtensionInfo((s) => s.checked);
  const lastSync = useStore((s) => s.lastSync);
  const pending = usePending((s) => s.payloads);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);

  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 60_000);
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== window || ev.data?.type !== MESSAGE_TYPE + '/refresh-reply') return;
      setBusy(false);
      const n = Number(ev.data.tabs) || 0;
      const woken = Number(ev.data.woken) || 0;
      setMsg(
        n
          ? `Looked again in ${n} open tab${n === 1 ? '' : 's'}${woken ? ` (${woken} woken from sleep)` : ''}.`
          : 'Open ATPLQ or FreeTAS in a tab of this browser first.',
      );
      window.setTimeout(() => setMsg(''), 8000);
    };
    window.addEventListener('message', onMsg);
    return () => {
      clearInterval(t);
      window.removeEventListener('message', onMsg);
    };
  }, []);

  if (!ext) return null;
  const when = (b: 'atplq' | 'freetas') => {
    const a = lastSync[b];
    const p = pending[b]?.capturedAt;
    return a && p ? (a > p ? a : p) : (a ?? p);
  };
  const banks = (['atplq', 'freetas'] as const).map((b) => {
    const w = when(b);
    const c = checked[b];
    const age = (iso: string) => Date.now() - new Date(iso).getTime();
    const fresh: Fresh = c ? (age(c) > 15 * 60_000 ? 'old' : 'ok') : w ? (age(w) > 6 * 3600_000 ? 'old' : 'ok') : 'none';
    const said = c ? `checked ${ago(c)}` : w ? `read ${ago(w)}` : 'not read yet';
    const tip = `${BANK_LABEL[b]}: ${said}${c && w ? `; last new data ${ago(w)}` : ''}`;
    return { b, fresh, said, tip };
  });
  return (
    <div className="datalink" role="status">
      {banks.map(({ b, fresh, said, tip }) => (
        <span key={b} className={`dl-bank ${fresh}`} data-tip={tip} tabIndex={0} aria-label={tip}>
          <i aria-hidden="true" />
          {BANK_LABEL[b]}
          <span className="dl-when">{fresh === 'none' ? '–' : said.replace(/^(checked|read) /, '')}</span>
        </span>
      ))}
      {/* Safari reads a bank's tab whenever it is in front: nothing to ask for from here */}
      {!safari && (
        <button
          type="button"
          className={`dl-refresh${busy ? ' busy' : ''}`}
          disabled={busy}
          aria-label={busy ? 'Updating…' : 'Update now: read the open ATPLQ and FreeTAS tabs again'}
          data-tip={busy ? 'Updating…' : 'Update now: read the open ATPLQ and FreeTAS tabs again'}
          onClick={() => {
            setBusy(true);
            setMsg('');
            window.postMessage({ type: MESSAGE_TYPE + '/refresh' }, location.origin);
            window.setTimeout(() => setBusy(false), 8000);
          }}
        >
          <Icon name="refresh" />
        </button>
      )}
      {msg && <span className="dl-msg">{msg}</span>}
    </div>
  );
}
