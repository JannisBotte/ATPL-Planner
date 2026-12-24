import { Fragment, type ReactNode } from 'react';
import { PASS_MARK, SAFE_MARK, SUBJECTS } from '../../domain/syllabus';
import type { SubjectCode } from '../../domain/types';
import type { Model } from '../../engine/model';
import { subjectGroup } from '../labels';
import Icon from './Icon';
import Ring from './Ring';
import SubjectIcon from './SubjectIcon';

const status = (v: number | null) => (v == null ? '' : v < PASS_MARK ? 'bad' : v >= SAFE_MARK ? 'ok' : 'warn');

/**
 * Every subject as a tile: the ring is the share of its ATPLQ questions seen, the columns are its topics,
 * each as high as your score there. A tap opens the subject right below its row.
 */
export default function SubjectTiles({
  model,
  open,
  onOpen,
  detail,
}: {
  model: Model;
  open: SubjectCode | null;
  onOpen: (code: SubjectCode | null) => void;
  detail: (code: SubjectCode) => ReactNode;
}) {
  const idle = (code: SubjectCode) => !model.subjects[code].seen && model.subjects[code].score == null;
  const active = SUBJECTS.filter((x) => !idle(x.code));
  const waiting = SUBJECTS.filter((x) => idle(x.code));
  return (
    <>
      {active.length > 0 && <Legend />}
      <div className="tile-grid">
        {active.map((x) => {
          const sm = model.subjects[x.code];
          const share = sm.seen / Math.max(1, sm.total);
          // a few questions of many are not "0 %"
          const seen = share > 0 && share < 0.01 ? '<1' : String(Math.round(share * 100));
          const score = sm.score == null ? null : Math.round(sm.score);
          const on = open === x.code;
          return (
            <Fragment key={x.code}>
              <button
                type="button"
                id={`subj-${x.code}`}
                className={`tile${on ? ' on' : ''}`}
                aria-expanded={on}
                aria-label={`${x.name}: ${seen} % of the questions seen, ${score == null ? 'no score yet' : `score ${score} %`}`}
                onClick={() => onOpen(on ? null : x.code)}
              >
                <Ring value={share} size={54} width={6}>
                  <b className="tile-seen">
                    {seen}
                    <small>%</small>
                  </b>
                </Ring>
                <span className="tile-txt">
                  <b className="tile-name" data-sg={subjectGroup(x.code)}>
                    {x.short}
                    <SubjectIcon code={x.code} />
                  </b>
                  <span className="tile-full">{x.name}</span>
                </span>
                <span className="tile-score">
                  <b className={status(score)}>{score == null ? '–' : `${score} %`}</b>
                  <small>score</small>
                </span>
                <span className="tile-topics" aria-hidden="true">
                  {x.topics.map((t) => {
                    const v = model.topics[t.id].score;
                    return (
                      <i
                        key={t.id}
                        title={`${t.id} ${t.title}: ${v == null ? (model.topics[t.id].seen ? 'no score yet' : 'not started') : `${Math.round(v)} %`}`}
                      >
                        {v != null && <i className={status(v)} style={{ height: `${Math.max(12, v)}%` }} />}
                      </i>
                    );
                  })}
                </span>
              </button>
              {on && <div className="tile-detail">{detail(x.code)}</div>}
            </Fragment>
          );
        })}
      </div>
      {waiting.length > 0 && (
        <>
          <h3 className="tile-rest-title">
            No ATPLQ results yet <small>{waiting.length}</small>
          </h3>
          <div className="tile-grid rest">
            {waiting.map((x) => {
              const on = open === x.code;
              return (
                <Fragment key={x.code}>
                  <button
                    type="button"
                    id={`subj-${x.code}`}
                    className={`tile idle${on ? ' on' : ''}`}
                    aria-expanded={on}
                    aria-label={`${x.name}: no ATPLQ results yet`}
                    onClick={() => onOpen(on ? null : x.code)}
                  >
                    <span className="tile-txt">
                      <b className="tile-name" data-sg={subjectGroup(x.code)}>
                        {x.short}
                        <SubjectIcon code={x.code} />
                      </b>
                      <span className="tile-full">{x.name}</span>
                    </span>
                    <Icon name="chevron" className="icon inline" />
                  </button>
                  {on && <div className="tile-detail">{detail(x.code)}</div>}
                </Fragment>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

const Legend = () => (
  <div className="tile-legend sm mut">
    <span>
      <i className="tile-key-ring" /> questions seen
    </span>
    <span>
      <i className="tile-key-col" /> one column per topic, as high as its score
    </span>
    <span>
      <i className="tile-key bad" /> below {PASS_MARK} %
    </span>
    <span>
      <i className="tile-key warn" /> {PASS_MARK}–{SAFE_MARK - 1} %
    </span>
    <span>
      <i className="tile-key ok" /> {SAFE_MARK} % or more
    </span>
  </div>
);
