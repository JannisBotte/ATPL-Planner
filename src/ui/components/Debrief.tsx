import { useEffect, useMemo, useState } from 'react';
import { askAssistant } from '../../assistant/ask';
import { today } from '../../domain/dates';
import { debrief, debriefDay, debriefFacts, sameNumbers } from '../../engine/debrief';
import { useAccount } from '../../sync/accountSession';
import { usePlanner } from '../hooks';

const ON = 'atplPlanner.debriefAi';
const KEPT = 'atplPlanner.debrief';
/** The last text the assistant wrote ('' when it did not answer), and the figures it is about. */
const kept = (): { user: string; asked: string; facts: string; text: string } | null => {
  try {
    return JSON.parse(localStorage.getItem(KEPT) ?? 'null');
  } catch {
    return null;
  }
};

/**
 * How it is going, new every Sunday and Wednesday: what is solid, what needs work, how much you do. The planner knows
 * this by itself; once you say so on this device, the assistant puts it into words, and its text is shown only if
 * every number in it is one of ours.
 */
export default function Debrief() {
  const s = usePlanner();
  const user = useAccount((a) => a.user);
  const uid = user?.uid;
  const day = debriefDay(today());
  const d = useMemo(() => debrief(s, day), [s, day]);
  const facts = d ? debriefFacts(d) : '';
  const [on, setOn] = useState(() => localStorage.getItem(ON) === 'on');
  const [note, setNote] = useState(kept);
  const have = !!note && note.user === uid && note.facts === facts;

  useEffect(() => {
    // at most once a day, even if results from before change the figures again
    if (!on || !uid || !facts || have || (note?.user === uid && note.asked === today())) return;
    let gone = false;
    // a moment's wait: right after opening, results may still arrive
    const t = setTimeout(async () => {
      const r = await askAssistant([{ role: 'user', text: 'Write my debrief from these figures, in English.' }], facts, true);
      if (gone) return;
      const said = 'answer' in r ? r.answer.trim() : '';
      const next = { user: uid, asked: today(), facts, text: said.length <= 600 && sameNumbers(said, facts) ? said : '' };
      // offline: tried again next time
      if (!('error' in r && r.error === 'offline')) localStorage.setItem(KEPT, JSON.stringify(next));
      setNote(next);
    }, 3000);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [on, uid, facts, have, note]);

  if (!d) return null;
  const turn = (to: boolean) => {
    localStorage.setItem(ON, to ? 'on' : 'off');
    setOn(to);
  };
  const text = on && have ? note.text : '';
  return (
    <div className="debrief">
      <h3>How it’s going</h3>
      {text ? (
        <p className="sm">{text}</p>
      ) : (
        <dl className="sm">
          <div>
            <dt>Going well</dt>
            <dd>{d.good}</dd>
          </div>
          <div>
            <dt>Needs work</dt>
            <dd>{d.work}</dd>
          </div>
          <div>
            <dt>Last two weeks</dt>
            <dd>{d.pace}</dd>
          </div>
        </dl>
      )}
      {user && on && have && !text && (
        <p className="sm mut">The assistant had no good answer this time. It tries again with the next one.</p>
      )}
      {user && (!on || text) && (
        <button
          type="button"
          className="ghost sm"
          onClick={() => turn(!on)}
          title={on ? undefined : 'Sends these lines, without your name, to the assistant twice a week'}
        >
          {on ? 'Show as plain figures' : 'Let the assistant write it'}
        </button>
      )}
    </div>
  );
}
