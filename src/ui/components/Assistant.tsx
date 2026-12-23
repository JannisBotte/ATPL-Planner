import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { askAssistant, ERROR_TEXT } from '../../assistant/ask';
import { studySummary } from '../../assistant/context';
import { blocks, type Piece } from '../../assistant/format';
import { MAX_QUESTION, type Turn } from '../../assistant/protocol';
import { today } from '../../domain/dates';
import { useStore } from '../../store/useStore';
import { useAccount } from '../../sync/accountSession';
import { setSharesStudy, sharesStudy, useAssistant } from '../assistant';
import { openSignIn } from '../welcome';
import Icon from './Icon';

const EXAMPLES = [
  'Why do I have these sets today?',
  'What should I work on most?',
  'How do I add a result by hand?',
  'How do reviews work?',
];
const close = () => useAssistant.setState({ open: false, first: undefined });

/** A small window that answers questions about the planner, from the guide and (if you like) your plan and scores. */
export default function Assistant() {
  const { turns, left, first } = useAssistant();
  const user = useAccount((s) => s.user);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [share, setShare] = useState(sharesStudy);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  const ask = async (text: string) => {
    const question = text.trim().slice(0, MAX_QUESTION);
    if (!question || busy) return;
    const before = useAssistant.getState().turns;
    const next: Turn[] = [...before, { role: 'user', text: question }];
    useAssistant.setState({ turns: next });
    setQ('');
    setErr('');
    setBusy(true);
    const r = await askAssistant(next, sharesStudy() ? studySummary(useStore.getState(), today()) : undefined);
    setBusy(false);
    if ('answer' in r) useAssistant.setState({ turns: [...next, { role: 'assistant', text: r.answer }], left: r.left });
    else {
      // the question goes back into the field, so it can be sent again
      useAssistant.setState({ turns: before });
      setQ(question);
      setErr(ERROR_TEXT[r.error]);
    }
  };

  useEffect(() => {
    input.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  useEffect(() => {
    if (!first || !user) return;
    useAssistant.setState({ first: undefined });
    void ask(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, user]);
  useEffect(() => {
    // braces on purpose: in newer browsers scrollIntoView returns a promise, which React would take for a cleanup
    end.current?.scrollIntoView({ block: 'end' });
  }, [turns, busy, err]);

  return (
    <div className="search-back ask-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        className="ask-box card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ask-title"
        onKeyDown={(e) => e.key === 'Escape' && close()}
      >
        <header className="ask-head">
          <Icon name="chat" />
          <h2 id="ask-title">Ask the planner</h2>
          {turns.length > 0 && !busy && (
            <button type="button" className="ghost sm" onClick={() => useAssistant.setState({ turns: [] })}>
              New chat
            </button>
          )}
          <button type="button" className="ghost sm" onClick={close}>
            Close
          </button>
        </header>

        <div className="ask-body" aria-live="polite">
          {!turns.length && (
            <div className="ask-start">
              <p>Ask how something works here, or about your own plan. In any language.</p>
              {user &&
                EXAMPLES.map((x) => (
                  <button key={x} type="button" className="ask-example" onClick={() => void ask(x)}>
                    {x}
                  </button>
                ))}
            </div>
          )}
          {turns.map((t, i) =>
            t.role === 'user' ? (
              <p key={i} className="ask-q">
                {t.text}
              </p>
            ) : (
              <Answer key={i} text={t.text} />
            ),
          )}
          {busy && <p className="ask-wait mut">Looking it up…</p>}
          {err && (
            <p className="ask-err" role="alert">
              {err}
            </p>
          )}
          <div ref={end} />
        </div>

        {user ? (
          <form
            className="ask-form"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(q);
            }}
          >
            <div className="ask-field">
              <textarea
                ref={input}
                rows={1}
                value={q}
                maxLength={MAX_QUESTION}
                placeholder="Your question"
                aria-label="Your question"
                enterKeyHint="send"
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  void ask(q);
                }}
              />
              <button type="submit" disabled={busy || !q.trim()}>
                Ask
              </button>
            </div>
            <label className="ask-share sm">
              <input
                type="checkbox"
                checked={share}
                onChange={(e) => {
                  setShare(e.target.checked);
                  setSharesStudy(e.target.checked);
                }}
              />
              <span>Use my plan and scores (never your name, email or notes)</span>
            </label>
            <p className="ask-foot sm mut">
              An AI answers and can be wrong. When in doubt, see the{' '}
              <Link to="/guide" onClick={close}>
                Guide
              </Link>
              .{left !== undefined && ` ${left} question${left === 1 ? '' : 's'} left today.`}
            </p>
          </form>
        ) : (
          <div className="ask-form">
            <p className="sm">
              {user === null ? 'Sign in to ask: it keeps the free daily amount fair for everyone.' : 'Checking your sign-in…'}
            </p>
            {user === null && (
              <button
                type="button"
                onClick={() => {
                  close();
                  openSignIn();
                }}
              >
                Sign in
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Answer({ text }: { text: string }) {
  return (
    <div className="ask-a">
      {blocks(text).map((b, i) => {
        if (b.t === 'p')
          return (
            <p key={i}>
              <Line line={b.line} />
            </p>
          );
        const items = b.items.map((x, j) => (
          <li key={j}>
            <Line line={x} />
          </li>
        ));
        return b.ordered ? (
          <ol key={i} start={b.start}>
            {items}
          </ol>
        ) : (
          <ul key={i}>{items}</ul>
        );
      })}
    </div>
  );
}

function Line({ line }: { line: Piece[] }) {
  return line.map((p, i) =>
    p.t === 'link' ? (
      <Link key={i} to={p.to} onClick={close}>
        {p.v}
      </Link>
    ) : p.t === 'bold' ? (
      <b key={i}>{p.v}</b>
    ) : (
      <span key={i}>{p.v}</span>
    ),
  );
}
