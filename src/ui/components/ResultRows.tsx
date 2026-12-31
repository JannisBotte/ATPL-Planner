import { Link } from 'react-router-dom';
import { SUBJECT } from '../../domain/syllabus';
import type { ResultLog } from '../../domain/types';
import { examPct, isExamMode } from '../../engine/mockResult';
import { useStore } from '../../store/useStore';
import { BANK_LABEL, MODE_LABEL, refLabel } from '../labels';
import { BANK_TIP, MODE_TIP } from '../tips';
import Icon from './Icon';
import { scoreClass } from './SyncPrompt';

const time = (l: ResultLog) => (l.at ? new Date(l.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');

/** Topics a row names; more than that are counted, the opened result lists them all. */
const MOST = 3;

/** The results of a day, one row each: what, how much, the score. The whole row opens the result to correct it. */
export default function ResultRows({ date, items }: { date: string; items: ResultLog[] }) {
  const plan = useStore((s) => s.plans[date]);
  const setOf = (l: ResultLog) => (l.taskId ? plan?.tasks.find((t) => t.id === l.taskId) : undefined);
  return (
    <ul className="hist-list">
      {items.map((l) => {
        const set = setOf(l);
        const refs = l.subtopics?.length ? l.subtopics : l.topics;
        return (
          <li key={l.id} className={`m-${l.mode}`}>
            <span className="hist-what">
              <b>{SUBJECT[l.subject].name}</b>
              {l.name && <span>{l.name}</span>}
              {l.parts?.length ? (
                <span className="hist-parts">
                  {l.parts.map((x, i) => {
                    const pct = Math.round((x.correct / x.questions) * 100);
                    return (
                      <span key={x.id}>
                        {i > 0 && ' · '}
                        {refLabel(x.id)} <b className={scoreClass(pct)}>{pct} %</b>{' '}
                        <span className="mut">
                          ({x.correct}/{x.questions})
                        </span>
                      </span>
                    );
                  })}
                </span>
              ) : (
                refs.length > 0 && (
                  <span className="hist-refs" title={refs.length > MOST ? refs.map(refLabel).join(' · ') : undefined}>
                    {(refs.length > MOST ? refs.slice(0, MOST - 1) : refs).map(refLabel).join(' · ')}
                    {refs.length > MOST && ` · ${refs.length - MOST + 1} more`}
                  </span>
                )
              )}
              <span className="mut">
                {l.at && `${time(l)} · `}
                <span className="nw" data-tip={MODE_TIP[l.mode]}>
                  {MODE_LABEL[l.mode]}
                </span>
                {' · '}
                <span data-tip={BANK_TIP[l.bank]}>{BANK_LABEL[l.bank]}</span>
                {', '}
                <span className="nw">
                  {l.questions}
                  <span className="wide"> question{l.questions === 1 ? '' : 's'}</span>
                  <span className="narrow" aria-hidden="true">
                    {' '}
                    Q
                  </span>
                </span>
                {l.correct != null && (
                  <>
                    {', '}
                    <span className="nw">{l.correct} right</span>
                  </>
                )}
                {!!l.skipped && (
                  <>
                    {', '}
                    <span className="nw">{l.skipped} unanswered</span>
                  </>
                )}
                {!!l.skipped && isExamMode(l.mode) && examPct(l) != null && (
                  <>
                    {', '}
                    <span className="nw">{Math.round(examPct(l)!)} % in the exam</span>
                  </>
                )}
                {set && set.questions !== l.questions && (
                  <>
                    {', '}
                    <span className="nw">{set.questions} planned</span>
                  </>
                )}
              </span>
              {l.source === 'extension' && l.bank === 'atplq' && !l.parts?.some((x) => x.id.split('-').length === 3) && (
                <span className="add-subs">Add scores per subtopic</span>
              )}
            </span>
            <b className={`hist-num ${scoreClass(l.pct)}`}>{l.pct == null ? '–' : `${l.pct} %`}</b>
            <Link className="hist-edit" to={`/add?edit=${l.id}`} aria-label={`Edit ${SUBJECT[l.subject].name}, ${l.questions} questions`}>
              <Icon name="chevron" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
