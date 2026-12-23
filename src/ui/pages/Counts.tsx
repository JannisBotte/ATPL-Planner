import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { atplqCountriesOf } from '../../domain/defaults';
import { SUBJECTS, type SubjectDef } from '../../domain/syllabus';
import type { Bank, PlannerState } from '../../domain/types';
import { enteredTotal, subjectTotalOf, subtopicTotals, topicTotalOf, type TotalSource } from '../../engine/model';
import { snapshot, useStore } from '../../store/useStore';
import Hero from '../components/Hero';
import Icon from '../components/Icon';
import { BANK_LABEL, subjectGroup } from '../labels';
import { useTotalsPick } from '../components/TotalsPick';
import { bankTotalChanges, ptOf, takeTotals, typedTopicTotals } from '../../import/bankTotals';
import { SUBJECT } from '../../domain/syllabus';
import { fmtDate, today } from '../../domain/dates';
import { FREETAS_LIST_DATE, FREETAS_LIST_PTS, freetasListRows } from '../../import/freetasList';
import { ATPLQ_LIST_DATE, ATPLQ_LIST_FILTER, ATPLQ_LIST_SUBJECTS, atplqListRows } from '../../import/atplqList';
import { progressTests } from '../../engine/phases';
import type { SubjectCode } from '../../domain/types';

const SOURCE: Record<TotalSource, { text: string; color: string }> = {
  entered: { text: 'Entered', color: 'var(--ok)' },
  parts: { text: 'Sum of parts', color: 'var(--accent)' },
  estimate: { text: 'Estimate', color: 'var(--mut)' },
};

/** A count: free typing, saved when you leave the field or press Enter; empty removes it. */
function CountInput({ value, estimate, label, onSave }: { value?: number; estimate: number; label: string; onSave: (v?: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text == null) return;
    const v = Math.round(+text.replace(/[^\d]/g, ''));
    onSave(text.trim() === '' || !(v > 0) ? undefined : Math.min(20000, v));
    setText(null);
  };
  return (
    <input
      className="count-in"
      type="text"
      inputMode="numeric"
      enterKeyHint="done"
      aria-label={label}
      placeholder={`≈ ${Math.round(estimate)}`}
      value={text ?? (value != null ? String(value) : '')}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
    />
  );
}

const BANK_NAME: Record<Bank, string> = { atplq: 'ATPLQ', freetas: 'FreeTAS' };
/** Where a count comes from. Nothing for an estimate: the ≈ in the field says it. */
const Source = ({ s, from }: { s: TotalSource; from?: Bank | false }) =>
  s === 'estimate' ? (
    <span />
  ) : (
    <span className="tag" style={{ ['--mc' as string]: SOURCE[s].color }}>
      {from && s === 'entered' ? `From ${BANK_NAME[from]}` : SOURCE[s].text}
    </span>
  );
const fromBank = (state: PlannerState, bank: Bank, id: string) =>
  state.settings.questionTotalsFrom?.[bank]?.[id] === 'bank' && hasOwn(state, bank, id);
const hasOwn = (state: PlannerState, bank: Bank, id: string) => state.settings.questionTotals?.[bank]?.[id] != null;

/**
 * Question counts per bank, subject, topic and subtopic, entered by hand or taken over from FreeTAS once
 * you confirm: the planner takes totals only from here. Empty fields are estimated from the syllabus weights.
 */
export default function Counts() {
  const store = useStore();
  const update = useStore((s) => s.updateSettings);
  const state = snapshot(store);
  const [bank, setBank] = useState<Bank>('atplq');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const toggle = (id: string) => setOpen((o) => ({ ...o, [id]: !o[id] }));

  const save = (id: string, v?: number) => {
    const all = store.settings.questionTotals ?? {};
    const next = { ...(all[bank] ?? {}) };
    if (v == null) delete next[id];
    else next[id] = v;
    // typed by you now, no longer the bank's count
    const marks = { ...(store.settings.questionTotalsFrom?.[bank] ?? {}) };
    delete marks[id];
    const patch: Parameters<typeof update>[0] = {
      questionTotals: { ...all, [bank]: next },
      questionTotalsFrom: { ...store.settings.questionTotalsFrom, [bank]: marks },
    };
    // the old ATPLQ subject field would still count: an entry here replaces it
    if (bank === 'atplq' && /^\d{3}$/.test(id) && store.settings.atplqSubjectTotals?.[id as SubjectDef['code']] != null) {
      const old = { ...store.settings.atplqSubjectTotals };
      delete old[id as SubjectDef['code']];
      patch.atplqSubjectTotals = old;
    }
    update(patch);
  };

  const done = SUBJECTS.filter((x) => subjectTotalOf(state, x.code, bank).source !== 'estimate').length;

  return (
    <main>
      <Hero page="/counts">
        <h1>Question counts</h1>
        <p className="lede">
          How many questions each subject has in {BANK_LABEL[bank]}, with your filters. The planner uses only the counts here: typed by you,
          or taken over from FreeTAS after you confirm. They sync to your other devices.
        </p>
      </Hero>

      <section className="card">
        <div className="row wrap" style={{ justifyContent: 'space-between' }}>
          <div className="seg" role="group" aria-label="Question bank">
            {(['atplq', 'freetas'] as Bank[]).map((b) => (
              <button key={b} type="button" aria-pressed={bank === b} onClick={() => setBank(b)}>
                {BANK_LABEL[b]}
              </button>
            ))}
          </div>
          <span className="sm mut">
            {done} of {SUBJECTS.length} subjects entered
          </span>
        </div>
        <p className="sm mut" style={{ maxWidth: '75ch' }}>
          Enter the number {BANK_LABEL[bank]} shows for each subject
          {bank === 'atplq' ? (
            <>
              {' '}
              with the filters from <Link to="/settings">Settings</Link> (
              {[...atplqCountriesOf(store.settings), store.settings.atplqFilter].join(', ')})
            </>
          ) : null}
          . An empty field uses an estimate (≈).
        </p>
        <details className="sm">
          <summary>Topics, sums and estimates</summary>
          <p className="mut" style={{ maxWidth: '75ch' }}>
            Topics and subtopics are optional: open a subject to enter them. Once every topic has a count, the subject is their sum; a
            subject count is then not needed. Estimates come from the syllabus weights. Clear a field to go back to the estimate.
          </p>
        </details>

        <FromList key={bank} bank={bank} />
        {bank === 'freetas' && <FromFreetas />}
        {bank === 'freetas' && <QuickEntry />}

        <ul className="counts">
          {SUBJECTS.map((x) => (
            <SubjectRow key={x.code} x={x} bank={bank} state={state} open={open} toggle={toggle} save={save} />
          ))}
        </ul>
      </section>
    </main>
  );
}

/** FreeTAS's own names where it splits a subject. */
const FT_NAME: Partial<Record<SubjectCode, string>> = { '021': 'Airframe & Systems, Power Plant or Electrics' };

/**
 * Typing the counts from FreeTAS's Topic & Subtopic Filter, for the iPad where the extension does not run:
 * one subject at a time, its topics in the same order as there, Enter jumps to the next.
 */
function QuickEntry() {
  const store = useStore();
  const update = useStore((s) => s.updateSettings);
  const state = snapshot(store);
  const now = today();
  // the subject of the next progress test first
  const first = progressTests(state).find((e) => e.endDate >= now)?.subjects[0] ?? SUBJECTS[0].code;
  const [code, setCode] = useState<SubjectCode>(first);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<string | null>(null);
  const x = SUBJECT[code];
  const mine = store.settings.questionTotals?.freetas ?? {};
  const valueOf = (id: string) => vals[id] ?? (mine[id] != null ? String(mine[id]) : '');
  const num = (t: string) => {
    const v = Math.round(+t.replace(/[^\d]/g, ''));
    return t.trim() && v > 0 ? Math.min(5000, v) : undefined;
  };
  const sum = x.topics.reduce((a, t) => a + (num(valueOf(t.id)) ?? 0), 0);
  const changed = Object.keys(vals).length > 0;
  const pt = ptOf(state, code, now);
  const pick = (c: SubjectCode) => {
    setCode(c);
    setVals({});
    setSaved(null);
  };
  const save = () => {
    update(typedTopicTotals(state, 'freetas', code, Object.fromEntries(x.topics.map((t) => [t.id, num(valueOf(t.id))]))));
    setVals({});
    setSaved(`${x.short} saved: ${sum} questions in ${x.topics.filter((t) => num(valueOf(t.id))).length} topics.`);
  };
  const next = (i: number) => (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const inputs = [...document.querySelectorAll<HTMLInputElement>('.quick input')];
    const to = inputs[i + 1];
    if (to) to.focus();
    else e.currentTarget.blur();
  };
  return (
    <section className="quick" aria-label="Quick entry from the FreeTAS filter">
      <h3>Quick entry from the FreeTAS filter</h3>
      <p className="sm mut" style={{ maxWidth: '75ch' }}>
        For the iPad, where the extension does not run. In FreeTAS, open the Topic &amp; Subtopic Filter for{' '}
        <b>{FT_NAME[code] ?? x.name}</b>
        {pt ? (
          <>
            {' '}
            · <b>{pt}</b>
          </>
        ) : null}
        , then type the number of questions (“Qs”) of each topic it lists, top to bottom. Leave out the topics it does not list.
      </p>
      <label className="f quick-subject">
        Subject
        <select value={code} onChange={(e) => pick(e.target.value as SubjectCode)}>
          {SUBJECTS.map((s) => (
            <option key={s.code} value={s.code}>
              {s.code} {s.name}
            </option>
          ))}
        </select>
      </label>
      <ol className="quick-list">
        {x.topics.map((t, i) => (
          <li key={t.id}>
            <span className="mut">{t.id.replace('-', ' ')}</span>
            <span className="count-title">{t.title}</span>
            <input
              type="text"
              inputMode="numeric"
              enterKeyHint={i === x.topics.length - 1 ? 'done' : 'next'}
              aria-label={`${t.id} ${t.title}, questions in FreeTAS`}
              placeholder="–"
              value={valueOf(t.id)}
              onChange={(e) => {
                setVals((v) => ({ ...v, [t.id]: e.target.value }));
                setSaved(null);
              }}
              onKeyDown={next(i)}
            />
          </li>
        ))}
      </ol>
      <div className="row wrap quick-foot">
        <span className="sm">
          Sum <b>{sum}</b> questions: FreeTAS shows it at the top of the filter (“…/{sum || 'n'} Qs”) when every topic is ticked.
        </span>
        <button type="button" className="pri" disabled={!changed} onClick={save}>
          Save {x.short} counts
        </button>
      </div>
      {saved && (
        <p className="sm ok-text" role="status">
          {saved}
        </p>
      )}
    </section>
  );
}

/** A question list kept in the app (FreeTAS: counted from the school's exports; ATPLQ: read from its overview), where it differs from yours. */
function FromList({ bank }: { bank: Bank }) {
  const store = useStore();
  const update = useStore((s) => s.updateSettings);
  const state = snapshot(store);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const changes = useMemo(
    () => bankTotalChanges(state, bank, bank === 'atplq' ? atplqListRows() : freetasListRows()),
    [store.settings, bank],
  );
  const pick = useTotalsPick(changes, bank === 'atplq' ? 'ATPLQ' : 'FreeTAS');
  if (!changes.length) return null;
  return (
    <div className="callout from-bank">
      <Icon name="upload" />
      <div className="grow">
        {bank === 'atplq' ? (
          <p className="sm" style={{ margin: '0 0 6px' }}>
            <b>ATPLQ’s own counts are ready to use:</b> {Object.keys(ATPLQ_LIST_SUBJECTS).length} subjects with their topics and subtopics,
            from its overview of {fmtDate(ATPLQ_LIST_DATE, { day: 'numeric', month: 'short', year: 'numeric' })} ({ATPLQ_LIST_FILTER}).
          </p>
        ) : (
          <p className="sm" style={{ margin: '0 0 6px' }}>
            From the FreeTAS question bank of {fmtDate(FREETAS_LIST_DATE, { day: 'numeric', month: 'short', year: 'numeric' })} (
            {FREETAS_LIST_PTS.join(', ')}): the questions per topic, each subject as the sum of its topics. Subjects that none of these
            tests had stay estimated.
          </p>
        )}
        {pick.view}
        <div className="row">
          <button
            type="button"
            className="pri"
            disabled={!pick.chosen.length}
            onClick={() =>
              update(
                takeTotals(
                  state,
                  bank,
                  pick.chosen,
                  changes.filter((c) => !pick.chosen.includes(c)),
                ),
              )
            }
          >
            Take over ticked ({pick.chosen.length})
          </button>
        </div>
      </div>
    </div>
  );
}

/** The counts FreeTAS showed at the last read, where they differ from yours: to take over in one go. */
function FromFreetas() {
  const store = useStore();
  const update = useStore((s) => s.updateSettings);
  const state = snapshot(store);
  const changes = useMemo(
    () =>
      bankTotalChanges(
        state,
        'freetas',
        Object.entries(store.bankStats.freetas).map(([id, r]) => ({ id, subject: id.slice(0, 3), total: r.total, pts: r.pts })),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store.bankStats.freetas, store.settings],
  );
  const pick = useTotalsPick(changes);
  if (!changes.length) return null;
  return (
    <div className="callout from-bank">
      <Icon name="upload" />
      <div className="grow">
        {pick.view}
        <div className="row">
          <button
            type="button"
            className="pri"
            disabled={!pick.chosen.length}
            onClick={() =>
              update(
                takeTotals(
                  state,
                  'freetas',
                  pick.chosen,
                  changes.filter((c) => !pick.chosen.includes(c)),
                ),
              )
            }
          >
            Take over ticked ({pick.chosen.length})
          </button>
        </div>
      </div>
    </div>
  );
}

function SubjectRow({
  x,
  bank,
  state,
  open,
  toggle,
  save,
}: {
  x: SubjectDef;
  bank: Bank;
  state: PlannerState;
  open: Record<string, boolean>;
  toggle: (id: string) => void;
  save: (id: string, v?: number) => void;
}) {
  const tot = subjectTotalOf(state, x.code, bank);
  const own = enteredTotal(state, x.code, bank);
  const known = x.topics.map((t) => topicTotalOf(state, t.id, bank)).filter((k) => k.source !== 'estimate');
  const topicSum = known.reduce((a, k) => a + k.v, 0);
  const allKnown = known.length === x.topics.length;
  const key = `${bank}:${x.code}`;
  return (
    <li className="count-subject">
      <div className="count-row">
        <span className="count-name">
          <b data-sg={subjectGroup(x.code)}>{x.short}</b> <span className="mut">{x.code}</span>{' '}
          <span className="count-title">{x.name}</span>
        </span>
        <Source s={tot.source} from={own != null && fromBank(state, bank, x.code) && bank} />
        <CountInput
          key={`${key}:${own ?? ''}`}
          value={own}
          estimate={tot.v}
          label={`${x.name}, questions`}
          onSave={(v) => save(x.code, v)}
        />
        <button type="button" className="ghost count-open" aria-expanded={!!open[key]} onClick={() => toggle(key)}>
          Topics <Icon name="chevron" />
        </button>
      </div>
      {own != null && (topicSum > own || (allKnown && topicSum < own)) && (
        <p className="sm warn-text">
          The topics add up to {topicSum}, {topicSum > own ? 'more' : 'less'} than the {own} for the subject: the planner uses{' '}
          {tot.v.toLocaleString('en-GB')}
          {allKnown ? ', the topics’ sum' : ', with an estimate for the topics without a count'}.
        </p>
      )}
      {open[key] && (
        <ul className="count-topics">
          {x.topics.map((t) => {
            const tt = topicTotalOf(state, t.id, bank);
            const tOwn = enteredTotal(state, t.id, bank);
            const subs = subtopicTotals(state, t.id, bank);
            const tk = `${bank}:${t.id}`;
            return (
              <li key={t.id}>
                <div className="count-row">
                  <span className="count-name">
                    <span className="mut">{t.id}</span> <span className="count-title">{t.title}</span>
                  </span>
                  <Source s={tt.source} from={tOwn != null && fromBank(state, bank, t.id) && bank} />
                  <CountInput
                    key={`${tk}:${tOwn ?? ''}`}
                    value={tOwn}
                    estimate={tt.v}
                    label={`${t.id} ${t.title}, questions`}
                    onSave={(v) => save(t.id, v)}
                  />
                  {t.subtopics.length ? (
                    <button type="button" className="ghost count-open" aria-expanded={!!open[tk]} onClick={() => toggle(tk)}>
                      Subtopics <Icon name="chevron" />
                    </button>
                  ) : (
                    <span className="count-open" />
                  )}
                </div>
                {open[tk] && (
                  <ul className="count-subs">
                    {t.subtopics.map((st) => {
                      const sOwn = enteredTotal(state, st.id, bank);
                      return (
                        <li key={st.id} className="count-row">
                          <span className="count-name">
                            <span className="mut">{st.id}</span> <span className="count-title">{st.title}</span>
                          </span>
                          <Source s={sOwn != null ? 'entered' : 'estimate'} from={sOwn != null && fromBank(state, bank, st.id) && bank} />
                          <CountInput
                            key={`${bank}:${st.id}:${sOwn ?? ''}`}
                            value={sOwn}
                            estimate={subs[st.id] ?? 0}
                            label={`${st.id} ${st.title}, questions`}
                            onSave={(v) => save(st.id, v)}
                          />
                          <span className="count-open" />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
