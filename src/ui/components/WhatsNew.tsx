import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../../store/useStore';
import { useDialog } from '../dialog';
import { markNews, startNews, useNews, type News } from '../news';
import { useWelcome } from '../welcome';
import Icon from './Icon';

/** The window that says once what changed and what to do about it (see news.ts). Waits while the welcome window is open. */
export default function WhatsNew() {
  const list = useNews((s) => s.list);
  const greeting = useWelcome((s) => !!s.step);
  useEffect(() => startNews(!!useWelcome.getState().step || !useStore.getState().logs.length), []);
  return list.length && !greeting ? <Window key={list[0].n} list={list} /> : null;
}

function Window({ list }: { list: News[] }) {
  const [i, setI] = useState(0);
  const navigate = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const last = i === list.length - 1;
  const x = list[i];
  const close = (seen: number) => {
    markNews(seen);
    useNews.setState({ list: [] });
  };
  const done = () => close(list[list.length - 1].n);
  useDialog(box, true, done);
  return (
    <div className="welcome-back" role="presentation">
      <div ref={box} className="welcome card news" role="dialog" aria-modal="true" aria-labelledby="news-title">
        <div className="tour" key={x.n}>
          <div className="news-head">
            <div className="tour-icon" aria-hidden="true">
              <Icon name={x.icon} />
            </div>
            <div>
              <small>What’s new</small>
              <h2 id="news-title">{x.title}</h2>
            </div>
          </div>
          <p>{x.what}</p>
          <div className="news-do">
            <h3>{x.todo.length ? 'What you do' : 'Nothing to do'}</h3>
            {x.todo.length ? (
              <ul>
                {x.todo.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            ) : (
              <p>Everything works as before.</p>
            )}
            {x.link && (
              <button
                type="button"
                onClick={() => {
                  // the ones after this wait for the next time
                  close(x.n);
                  navigate(x.link!.to);
                }}
              >
                {x.link.label} <Icon name="right" />
              </button>
            )}
          </div>
        </div>
        {list.length > 1 && (
          <div className="tour-dots" role="img" aria-label={`${i + 1} of ${list.length}`}>
            {list.map((y, k) => (
              <i key={y.n} className={k === i ? 'on' : ''} />
            ))}
          </div>
        )}
        <div className="row welcome-nav">
          {i > 0 ? (
            <button type="button" className="ghost" onClick={() => setI(i - 1)}>
              Back
            </button>
          ) : last ? (
            <span />
          ) : (
            <button type="button" className="ghost" onClick={done}>
              Skip
            </button>
          )}
          <button type="button" className="pri" autoFocus onClick={() => (last ? done() : setI(i + 1))}>
            {last ? 'Got it' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}
