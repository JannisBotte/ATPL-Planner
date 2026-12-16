import { useEffect, useState } from 'react';
import { MESSAGE_TYPE } from '../../shared/schema';
import { usePending, useStore } from '../../store/useStore';
import { BANK_LABEL } from '../labels';
import { useExtensionInfo } from '../version';
import Icon from './Icon';

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

/**
 * How fresh the figures from ATPLQ and FreeTAS are, with "Update now": the extension then looks at
 * every open bank tab again at once. Shown only where the extension runs.
 */
export default function BankStatus() {
  const ext = useExtensionInfo((s) => s.version);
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
  return (
    <div className="bankline sm">
      <Icon name="refresh" />
      <span className="grow">
        {(['atplq', 'freetas'] as const).map((b, i) => {
          const w = when(b);
          const c = checked[b];
          return (
            <span key={b}>
              {i > 0 && ' · '}
              {BANK_LABEL[b]}:{' '}
              {c ? (
                <b
                  className={Date.now() - new Date(c).getTime() > 15 * 60_000 ? 'warn' : ''}
                  title={w ? `Last new data ${ago(w)}` : undefined}
                >
                  checked {ago(c)}
                </b>
              ) : w ? (
                <b className={Date.now() - new Date(w).getTime() > 6 * 3600_000 ? 'warn' : ''}>read {ago(w)}</b>
              ) : (
                'not read yet'
              )}
            </span>
          );
        })}
        {msg && <span className="mut"> · {msg}</span>}
      </span>
      <button
        className="ghost"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setMsg('');
          window.postMessage({ type: MESSAGE_TYPE + '/refresh' }, location.origin);
          window.setTimeout(() => setBusy(false), 8000);
        }}
      >
        {busy ? 'Updating…' : 'Update now'}
      </button>
    </div>
  );
}
