import { EXTRA_PREFIX } from '../../engine/extra';
import { useEffect, useMemo, useState } from 'react';
import { addDays, fmtDate, today } from '../../domain/dates';
import { resultInputOf } from '../../domain/defaults';
import { SUBJECT } from '../../domain/syllabus';
import type { Bank, ResultPart } from '../../domain/types';
import { acceptAll, proposeSync, type Choice, type Proposal } from '../../import/extensionBridge';
import { snapshot, useStore, usePending } from '../../store/useStore';
import { BANK_LABEL, MODE_LABEL, refLabel } from '../labels';
import { passedOn, useSyncStatus } from '../../sync/autoSync';
import { useAccount } from '../../sync/accountSession';
import { standalone } from '../push';
import { useExtensionInfo } from '../version';
import { openSignIn } from '../welcome';
import Icon from './Icon';
import { useTotalsPick } from './TotalsPick';

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayName = (d: string) => (d === today() ? 'Today' : d === addDays(today(), -1) ? 'Yesterday' : fmtDate(d));
const plural = (n: number, w: string, many = `${w}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? w : many}`;
export const scoreClass = (pct?: number) => (pct == null ? 'mut' : pct >= 85 ? 'ok' : pct >= 75 ? 'warn' : 'bad');

/**
 * Asks before results read by the extension are added: a line under the app bar on every page,
 * and a review of what is new (answers per topic, their score, the set of today they count as).
 */
export default function SyncPrompt() {
  const payloads = usePending((s) => s.payloads);
  const clearPending = usePending((s) => s.clear);
  const store = useStore();
  const accept = useStore((s) => s.acceptProposal);
  const input = resultInputOf(store.settings);
  const ask = input === 'ask';
  const list = useMemo(() => Object.values(payloads).filter((p) => !!p), [payloads]);

  const proposal = useMemo(
    () => (list.length ? proposeSync(snapshot(store), list, today()) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, store.bankStats, store.logs, store.plans, store.exams, store.timetable, store.settings],
  );

  // nothing new, only figures, or no question wanted: take it over without asking
  useEffect(() => {
    if (!list.length) return;
    // you enter results yourself: what the extension read is not used
    if (input === 'manual' || !proposal) clearPending();
    else if (proposal.quiet || !ask) {
      accept(proposal, acceptAll(proposal));
      clearPending();
    }
  }, [list, proposal, ask, input, accept, clearPending]);

  const [open, setOpen] = useState(false);
  const [later, setLater] = useState('');
  const key = list.map((p) => p.capturedAt).join();
  if (!proposal || proposal.quiet || !ask || later === key) return null;

  const answered = proposal.rows.reduce((a, r) => a + r.answered, 0);
  const banks = [
    ...new Set([
      ...proposal.rows.map((r) => r.bank),
      ...proposal.baseline.map((b) => b.bank),
      ...(proposal.totals.length ? (['freetas'] as const) : []),
    ]),
  ];
  const parts: string[] = [];
  const quizzes = proposal.rows.filter((r) => r.attempt).length;
  if (quizzes) parts.push(`${plural(quizzes, 'test')} with ${plural(answered, 'answer')}`);
  else if (answered) parts.push(`${plural(answered, 'new answer')} in ${plural(new Set(proposal.rows.map((r) => r.id)).size, 'topic')}`);
  for (const b of proposal.baseline) parts.push(`first read of ${BANK_LABEL[b.bank]}`);
  if (proposal.exams.length) parts.push(plural(proposal.exams.length, 'exam'));
  if (proposal.timetable.length) parts.push(plural(proposal.timetable.length, 'lesson'));
  if (proposal.totals.length) parts.push(`${plural(proposal.totals.length, 'question count')} from FreeTAS`);

  return (
    <div className="syncbar">
      {!open ? (
        <div className="callout">
          <Icon name="upload" />
          <div className="grow">
            <b>New from {banks.map((b) => BANK_LABEL[b]).join(' and ') || 'the extension'}:</b> {parts.join(', ')}. Add to your planner?
            <HomeScreenHint />
          </div>
          <div className="row">
            <button className="pri" onClick={() => setOpen(true)}>
              Review
            </button>
            <button className="ghost" onClick={() => setLater(key)}>
              Later
            </button>
          </div>
        </div>
      ) : (
        <Review
          proposal={proposal}
          onDone={(c) => {
            accept(proposal, c);
            clearPending();
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

/** In Safari with the script: the planner on the Home Screen gets the results through the account. */
function HomeScreenHint() {
  const safari = useExtensionInfo((x) => x.safari);
  const user = useAccount((a) => a.user);
  // shown anew after each round
  const sync = useSyncStatus((x) => x.state);
  // devices used together: they are there already
  const together = useStore((x) => x.settings.together);
  if (!safari || together || standalone()) return null;
  return user === null ? (
    <span className="sm mut hs-hint">
      Planner on your Home Screen?{' '}
      <button type="button" className="linkish" onClick={openSignIn}>
        Sign in here
      </button>{' '}
      too, and they also show up there.
    </span>
  ) : (
    <span className="sm mut hs-hint" role="status">
      {passedOn()
        ? 'Also on your Home Screen now: switch to the planner there, or review them here.'
        : sync === 'offline' || sync === 'error'
          ? 'Could not reach your account: they show up on your Home Screen later.'
          : 'Passing them on to your Home Screen… stay here a moment.'}
    </span>
  );
}

/** The choice to put a quiz in the place of your own entry. */
const SAME = 'same';

function Review({ proposal, onDone, onClose }: { proposal: Proposal; onDone: (c: Choice) => void; onClose: () => void }) {
  const [take, setTake] = useState<Record<string, boolean>>({});
  const [taskOf, setTaskOf] = useState<Record<string, string | null>>({});
  const [skip, setSkip] = useState<Bank[]>([]);
  const [exams, setExams] = useState(true);
  const [lessons, setLessons] = useState(true);
  const totals = useTotalsPick(proposal.totals);
  const big = new Set(proposal.rows.filter((r) => r.big).map((r) => r.key));
  const taken = (k: string) => take[k] ?? !big.has(k);
  // your own entry for the same quiz is replaced, unless you choose another line
  const sameFor = (r: Proposal['rows'][number]) => !!r.same && !(r.key in taskOf);
  const taskFor = (k: string, fallback?: string) => (k in taskOf ? taskOf[k] : (fallback ?? null));
  const taskName = (t: Proposal['tasks'][number]) =>
    `${dayName(t.date)}: ${t.id.startsWith(EXTRA_PREFIX) ? 'Extra set, ' : ''}${MODE_LABEL[t.mode]}, ${SUBJECT[t.subject].short} ${t.topics.join(', ')}`.trim();

  const choice = (): Choice => ({
    rows: Object.fromEntries(
      proposal.rows
        .filter((r) => taken(r.key))
        .map((r) => [r.key, { taskId: taskFor(r.key, r.taskId), ...(sameFor(r) ? { same: true } : {}) }]),
    ),
    exams,
    timetable: lessons,
    skipBanks: skip,
    totals: totals.chosen.map((t) => t.id),
  });
  const count = proposal.rows.filter((r) => taken(r.key)).reduce((a, r) => a + r.answered, 0);

  return (
    <section className="card review">
      <div className="shd">
        <h2>New results</h2>
        <button className="ghost" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="sm mut">Untick what you do not want: it is not offered again. Each test counts on the day you did it.</p>

      {proposal.baseline.map((b) => (
        <label key={b.bank} className="chk">
          <input
            type="checkbox"
            checked={!skip.includes(b.bank)}
            onChange={(e) => setSkip(e.target.checked ? skip.filter((x) => x !== b.bank) : [...skip, b.bank])}
          />
          <span>
            <b>First read of {BANK_LABEL[b.bank]}</b>: {plural(b.topics, 'topic')}, {b.seen.toLocaleString('en-GB')} questions answered so
            far. Use these figures for coverage and planning (no results are added for answers before today).
          </span>
        </label>
      ))}

      {proposal.rows.length > 0 && (
        <div className="imp">
          <table>
            <thead>
              <tr>
                <th />
                <th>Topic</th>
                <th className="r">Answered</th>
                <th className="r">Score</th>
                <th>Counts as</th>
              </tr>
            </thead>
            <tbody>
              {proposal.rows.map((r) => {
                const options = proposal.tasks.filter((t) => t.bank === r.bank && t.subject === r.subject && t.date === r.date);
                const what = r.id ? refLabel(r.id) : r.attempt?.topics.map(refLabel).join(', ') || 'whole subject';
                return (
                  <tr key={r.key} className={taken(r.key) ? '' : 'off'}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Add ${SUBJECT[r.subject].short} ${what}`}
                        checked={taken(r.key)}
                        onChange={(e) => setTake({ ...take, [r.key]: e.target.checked })}
                      />
                    </td>
                    <td>
                      <span className="tag bank">{BANK_LABEL[r.bank]}</span> <b>{SUBJECT[r.subject].short}</b> {r.attempt?.name ?? what}
                      <div className="sm mut">
                        {r.attempt ? `done ${r.date === today() ? '' : dayName(r.date) + ', '}${clock(r.at)}` : `read ${when(r.at)}`}
                      </div>
                      {r.attempt && <PartsLine parts={r.attempt.parts} />}
                      {r.big && <div className="sm bad">Many answers at once: tick it if you really did this many.</div>}
                    </td>
                    <td className="r">{r.answered}</td>
                    <td className={`r ${scoreClass(r.pct)}`}>{r.pct == null ? '–' : `${r.pct} %`}</td>
                    <td>
                      <select
                        value={sameFor(r) ? SAME : (taskFor(r.key, r.taskId) ?? '')}
                        onChange={(e) => {
                          const { [r.key]: _, ...rest } = taskOf;
                          setTaskOf(e.target.value === SAME ? rest : { ...rest, [r.key]: e.target.value || null });
                        }}
                        aria-label="Counts as"
                      >
                        {r.same && <option value={SAME}>Your own entry: replace it</option>}
                        {options.map((t) => (
                          <option key={t.id} value={t.id}>
                            {taskName(t)}
                          </option>
                        ))}
                        <option value="">Extra practice ({MODE_LABEL[r.extraMode]})</option>
                      </select>
                      {sameFor(r) && (
                        <div className="sm mut">
                          You entered {r.same!.questions} questions{r.same!.pct != null ? ` at ${r.same!.pct} %` : ''}: counted once.
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {proposal.rows.some((r) => r.bank === 'atplq' && r.attempt && !hasSubtopics(r.attempt.parts)) && (
        <p className="sm mut">Scores per subtopic were not read for every test. You can add them later under History › Edit.</p>
      )}

      {proposal.totals.length > 0 && totals.view}

      {proposal.exams.length > 0 && (
        <label className="chk">
          <input type="checkbox" checked={exams} onChange={(e) => setExams(e.target.checked)} />
          <span>
            Add {plural(proposal.exams.length, 'exam')}: {proposal.exams.map((e) => `${e.name} (${e.date})`).join(', ')}
          </span>
        </label>
      )}
      {proposal.timetable.length > 0 && (
        <label className="chk">
          <input type="checkbox" checked={lessons} onChange={(e) => setLessons(e.target.checked)} />
          <span>Add {plural(proposal.timetable.length, 'lesson')} to the timetable</span>
        </label>
      )}

      <div className="row">
        <button className="pri big" onClick={() => onDone(choice())}>
          <Icon name="check" />
          {count ? `Add ${plural(count, 'answer')}` : 'Save'}
        </button>
        {proposal.rows.length > 0 && (
          <button className="ghost" onClick={() => onDone({ ...choice(), rows: {}, exams: false, timetable: false })}>
            Add none
          </button>
        )}
      </div>
    </section>
  );
}

const hasSubtopics = (parts?: ResultPart[]) => !!parts?.some((p) => p.id.split('-').length === 3);

/** A quiz's answers per subtopic (and what stayed on a topic), to check before it is added. */
function PartsLine({ parts }: { parts?: ResultPart[] }) {
  if (!hasSubtopics(parts)) return null;
  return (
    <ul className="sm imp-parts" aria-label="Per subtopic">
      {parts!.map((p) => {
        const pct = Math.round((p.correct / p.questions) * 100);
        return (
          <li key={p.id}>
            <span className="mut">{p.id.split('-').length === 3 ? p.id : `${p.id} other`}</span>{' '}
            <span className={scoreClass(pct)}>{pct} %</span>{' '}
            <span className="mut">
              ({p.correct}/{p.questions})
            </span>
          </li>
        );
      })}
    </ul>
  );
}
