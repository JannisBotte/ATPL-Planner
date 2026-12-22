import { useStorageKept } from '../storage';
import { bookmarkletText, setBookmarkletOn, useBookmarklet } from '../bookmarklet';
import { inSeason, setXmas, useXmas } from '../season';
import { setTheme, useTheme, type ThemeChoice } from '../theme';
import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { fmtMinutes } from '../../domain/dates';
import { atplqCountriesOf, resultInputOf } from '../../domain/defaults';
import type { DayProfiles, Settings } from '../../domain/types';
import { learnSwitches, logHabits } from '../../engine/habits';
import { exportState } from '../../import/jsonBackup';
import { syncNow, useSyncStatus } from '../../sync/autoSync';
import { loadAccount } from '../../sync/accountSync';
import { accountsAvailable } from '../../sync/firebaseConfig';
import { loadGistConfig, saveGistConfig } from '../../sync/gistSync';
import { useStore } from '../../store/useStore';
import AccountCard from '../components/AccountCard';
import Hero from '../components/Hero';
import Icon from '../components/Icon';
import { ago } from '../time';
import ReviewCard from '../components/ReviewCard';
import { usePlanner } from '../hooks';
import { BANK_LABEL } from '../labels';
import { ATPLQ_COUNTRIES, ATPLQ_QUESTION_FILTERS } from '../atplqOptions';
import { disableReminders, enableReminders, pushSupport, remindersStatus, saveSchedule, showSample, type RemindersStatus } from '../push';

function Num({
  label,
  value,
  onChange,
  min = 0,
  max = 1000,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  // typing is free; the value is checked when you leave the field (or press Enter)
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text == null) return;
    const v = +text.replace(',', '.');
    if (text.trim() !== '' && Number.isFinite(v)) onChange(Math.max(min, Math.min(max, v)));
    setText(null);
  };
  return (
    <label className="f">
      {label}
      <input
        type="text"
        inputMode={step < 1 || min < 0 ? 'decimal' : 'numeric'}
        value={text ?? String(value)}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
        aria-description={`${min} to ${max}`}
      />
    </label>
  );
}

const OTHER = '__other';

/** A list to pick from, with "Other…" for a name that is not in it. */
function Choice({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (v: string) => void }) {
  const known = options.includes(value);
  const [other, setOther] = useState(!known);
  return (
    <div className="field">
      <label className="f">
        {label}
        <select
          value={other ? OTHER : value}
          onChange={(e) => {
            if (e.target.value === OTHER) setOther(true);
            else {
              setOther(false);
              onChange(e.target.value);
            }
          }}
        >
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
          <option value={OTHER}>Other…</option>
        </select>
      </label>
      {other && (
        <label className="f">
          <span className="sm">Name as ATPLQ shows it</span>
          <input value={value} maxLength={80} autoFocus={!known ? undefined : true} onChange={(e) => onChange(e.target.value)} />
        </label>
      )}
    </div>
  );
}

/** Several names from a list, shown as chips you can remove, plus a name typed in for one not listed. */
function MultiChoice({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const [other, setOther] = useState('');
  const add = (v: string) => {
    const t = v.trim();
    if (t && !value.includes(t)) onChange([...value, t]);
  };
  return (
    <div className="field full">
      <span className="lbl">{label}</span>
      <div className="chips" role="group" aria-label={`${label}, chosen`}>
        {value.length ? (
          value.map((v) => (
            <span key={v} className="chip">
              {v}
              <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))}>
                ×
              </button>
            </span>
          ))
        ) : (
          <span className="sm mut">None chosen</span>
        )}
      </div>
      <label className="f">
        <span className="sm">Add one</span>
        <select
          value=""
          onChange={(e) => {
            if (e.target.value === OTHER) setOther(' ');
            else add(e.target.value);
          }}
        >
          <option value="">Add a country…</option>
          {options
            .filter((o) => !value.includes(o))
            .map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          <option value={OTHER}>Other…</option>
        </select>
      </label>
      {other && (
        <div className="row" style={{ alignItems: 'end' }}>
          <label className="f grow">
            <span className="sm">Name as ATPLQ shows it</span>
            <input
              value={other.trimStart()}
              maxLength={80}
              autoFocus
              onChange={(e) => setOther(e.target.value || ' ')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  add(other);
                  setOther('');
                }
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              add(other);
              setOther('');
            }}
          >
            Add
          </button>
        </div>
      )}
    </div>
  );
}

function SyncCard() {
  const status = useSyncStatus();
  const [cfg, setCfg] = useState(loadGistConfig);
  const [token, setToken] = useState('');
  const [note, setNote] = useState('');
  const on = !!cfg && status.state !== 'off';
  const line =
    status.state === 'syncing'
      ? 'Syncing…'
      : status.state === 'error' || status.state === 'offline'
        ? status.message
        : status.at
          ? `Last synced ${ago(status.at)}.`
          : '';
  return (
    <section className="card sync-card" id="set-sync">
      <h2>{accountsAvailable() ? 'Sync through GitHub (advanced)' : 'Sync between devices'}</h2>
      <p className="sm mut" style={{ maxWidth: '75ch' }}>
        Keeps laptop, iPad and iPhone in step through one private GitHub gist: results, plans, exams, timetable and all settings. It runs by
        itself when you open the planner, a few seconds after each change and every 5 minutes. On each device you connect once with a GitHub
        token (classic, only the <b>gist</b> scope: GitHub → Settings → Developer settings → Personal access tokens). The token stays in
        this browser; it is not part of the synced data or backups.
      </p>
      {on ? (
        <>
          <p className={`sync-line ${status.state}`} role="status">
            <Icon name="cloud" /> <b>{status.state === 'error' ? 'Not syncing.' : 'On.'}</b> {line}
          </p>
          <div className="row">
            <button className="pri" disabled={status.state === 'syncing'} onClick={() => void syncNow()}>
              Sync now
            </button>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(cfg!.token);
                  setNote(
                    'Token copied. Paste it on your other device under Settings → Sync, then clear the clipboard. Treat it like a password.',
                  );
                } catch {
                  setNote('Copying is not allowed here. Use the token you created on GitHub.');
                }
              }}
            >
              Copy token for another device
            </button>
            <button
              className="danger"
              onClick={() => {
                saveGistConfig(null);
                setCfg(null);
                useSyncStatus.setState({ state: 'off', at: undefined, message: undefined });
                setNote('Sync switched off on this device. Your data stays here and in the gist.');
              }}
            >
              Switch off
            </button>
          </div>
        </>
      ) : (
        <form
          className="row"
          style={{ alignItems: 'end' }}
          onSubmit={(e) => {
            e.preventDefault();
            const c = { token: token.trim() };
            if (!c.token) return;
            saveGistConfig(c);
            setCfg(c);
            setToken('');
            setNote('');
            void syncNow();
          }}
        >
          <label className="f" style={{ flex: '1 1 280px' }}>
            GitHub token (gist scope)
            <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
          </label>
          <button className="pri" type="submit">
            Connect and sync
          </button>
        </form>
      )}
      {note && <p className="sm">{note}</p>}
      <p className="sm mut">
        A new device: open the planner, connect here with the same token, and everything from your other devices comes over. If two devices
        changed the same setting, the later change wins; results from both are kept.
      </p>
    </section>
  );
}

const HOURS = [7, 8, 9, 10, 12, 14, 16, 17, 18, 19, 20, 21, 22];
/** Hours offered for the morning preview of the day. */
const MORNING = [6, 7, 8, 9];
const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;
const hourList = (hs: number[]) =>
  hs
    .map(hourLabel)
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1');
/** Where the repository's secrets are set (this deployment's own repository). */
const SECRETS_URL = 'https://github.com/JannisBotte/ATPL-Planner/settings/secrets/actions';
const RUN_URL = 'https://github.com/JannisBotte/ATPL-Planner/actions/workflows/remind.yml';

function RemindersCard() {
  const sync = useSyncStatus();
  const syncOn = sync.state !== 'off' && !!loadGistConfig();
  const support = pushSupport();
  const [status, setStatus] = useState<RemindersStatus | null>(null);
  const [hours, setHours] = useState<number[]>([18]);
  const [morning, setMorning] = useState<number | undefined>(8);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const ready = syncOn && !!loadGistConfig()?.gistId;

  useEffect(() => {
    if (!ready) return;
    let live = true;
    remindersStatus()
      .then((r) => {
        if (!live) return;
        setStatus(r);
        if (r.schedule) {
          setHours(r.schedule.hours);
          setMorning(r.schedule.morning);
        }
      })
      .catch((e) => live && setNote(e instanceof Error ? e.message : 'Could not read the reminders.'));
    return () => {
      live = false;
    };
  }, [ready, sync.at]);

  const run = async (f: () => Promise<string>) => {
    setBusy(true);
    setNote('');
    try {
      setNote(await f());
      setStatus(await remindersStatus());
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'That did not work.');
    } finally {
      setBusy(false);
    }
  };
  const here = status?.here;
  const sched = status?.schedule;
  const changed = !!sched && (hours.join() !== sched.hours.join() || morning !== sched.morning);
  const others = status?.devices.filter((d) => d.id !== here?.id) ?? [];

  return (
    <section className="card remind-card" id="set-remind">
      <h2>Reminders</h2>
      <p className="sm mut" style={{ maxWidth: '75ch' }}>
        A notification when today’s sets are still open: at the hours you pick, it names what is left. Nothing comes on rest days or once
        everything is done. The morning preview names the day’s sets and the next exam when it is close. The hours are the same on all your
        devices; turn reminders on once on each device that should get them. They come from a job in the planner’s GitHub repository, so
        only its owner can set them up (see One-time setup below).
      </p>
      {!syncOn ? (
        <p className="sm">Turn on sync between devices above first.</p>
      ) : !ready ? (
        <p className="sm">Waiting for the first sync…</p>
      ) : support === 'install' ? (
        <p className="sm">
          On iPhone and iPad, notifications need the planner on the Home Screen: in Safari tap <b>Share</b> → <b>Add to Home Screen</b>,
          open it from there and come back here.
        </p>
      ) : support === 'unsupported' ? (
        <p className="sm">This browser cannot show notifications from the planner.</p>
      ) : support === 'denied' ? (
        <p className="sm">
          Notifications are blocked for the planner. Allow them in the browser’s site settings (on iPhone and iPad: Settings → Notifications
          → ATPL Planner), then reload.
        </p>
      ) : (
        <>
          <p className="sm" role="status">
            {sched && status?.devices.length ? (
              <>
                On every device with reminders at {hourList(sched.hours)}
                {sched.morning !== undefined && <>, a preview of the day at {hourLabel(sched.morning)}</>}.{' '}
              </>
            ) : null}
            {here ? <b>On on this {here.label}.</b> : <b>Off on this device.</b>}
          </p>
          <div className="f">
            <span className="sm">Remind me at</span>
            <div className="chips remind-hours" role="group" aria-label="Reminder hours">
              {HOURS.map((h) => {
                const on = hours.includes(h);
                return (
                  <button
                    key={h}
                    type="button"
                    className="chip"
                    aria-pressed={on}
                    disabled={busy}
                    // one hour stays picked
                    onClick={() =>
                      setHours(on ? (hours.length > 1 ? hours.filter((x) => x !== h) : hours) : [...hours, h].sort((a, b) => a - b))
                    }
                  >
                    {hourLabel(h)}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="f">
            <span className="sm">Morning preview</span>
            <div className="chips" role="group" aria-label="Morning preview">
              {[undefined, ...MORNING].map((h) => (
                <button
                  key={h ?? 'off'}
                  type="button"
                  className="chip"
                  aria-pressed={morning === h}
                  disabled={busy}
                  onClick={() => setMorning(h)}
                >
                  {h === undefined ? 'Off' : hourLabel(h)}
                </button>
              ))}
            </div>
          </div>
          <div className="row">
            {!here && (
              <button
                className="pri"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await enableReminders(hours, morning);
                    return '';
                  })
                }
              >
                <Icon name="bell" /> Turn on reminders here
              </button>
            )}
            {changed && (
              <button
                className={here ? 'pri' : ''}
                disabled={busy}
                onClick={() => void run(async () => (await saveSchedule(hours, morning), 'Saved for all your devices.'))}
              >
                Save for all devices
              </button>
            )}
            <button disabled={busy} onClick={() => void run(async () => (await showSample(), 'A sample notification was shown.'))}>
              Show a sample
            </button>
            {here && (
              <button
                className="danger"
                disabled={busy}
                onClick={() => void run(async () => (await disableReminders(), 'Reminders off on this device.'))}
              >
                Turn off here
              </button>
            )}
          </div>
        </>
      )}
      {others.length > 0 && (
        <ul className="remind-devices">
          {others.map((d) => (
            <li key={d.id}>
              <span>
                <b>{d.label}</b> <span className="mut">· reminders on</span>
              </span>
              <button
                className="sm"
                disabled={busy}
                onClick={() => void run(async () => (await disableReminders(d.id), `${d.label} removed.`))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {note && <p className="sm">{note}</p>}
      {status && (
        <details className="remind-setup">
          <summary>One-time setup on GitHub</summary>
          <p className="sm">
            The reminders are sent by a job on GitHub that looks every 10 minutes for what is due. GitHub sometimes starts it late, so a
            message can come a little after its hour, but it comes once. The job needs to know your gist once:
          </p>
          <ol className="sm">
            <li>
              <button
                className="sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(status.gistId);
                    setNote('Gist id copied. It lets anyone read your planner data: keep it private.');
                  } catch {
                    setNote('Copying is not allowed here.');
                  }
                }}
              >
                Copy gist id
              </button>
            </li>
            <li>
              Open the repository’s{' '}
              <a href={SECRETS_URL} target="_blank" rel="noreferrer">
                Actions secrets
              </a>
              , choose <b>New repository secret</b>, name it <code>PLANNER_GISTS</code> and paste the id.
            </li>
            <li>
              To try it: open the{' '}
              <a href={RUN_URL} target="_blank" rel="noreferrer">
                Reminders job
              </a>
              , <b>Run workflow</b> with <b>Send a test now</b> ticked. Every device with reminders gets a notification within a minute.
            </li>
          </ol>
        </details>
      )}
    </section>
  );
}

export default function SettingsPage() {
  const s = usePlanner();
  const update = useStore((x) => x.updateSettings);
  const restore = useStore((x) => x.restore);
  const reset = useStore((x) => x.reset);
  const [backup, setBackup] = useState('');
  const [msg, setMsg] = useState('');
  const st = s.settings;
  const set = (p: Partial<Settings>) => update(p);
  const setDay = (k: keyof DayProfiles, v: number) => set({ dayProfiles: { ...st.dayProfiles, [k]: v } });
  const sp = logHabits(s).overall;
  const learn = learnSwitches(s);
  return (
    <main>
      <Hero page="/settings">
        <h1>Settings</h1>
        <p className="lede">Your study time, how reviews are spaced, ATPLQ filters, sync between devices and backup.</p>
      </Hero>
      <JumpBar />
      <AccountCard />

      <section className="card" id="set-dates">
        <h2>You and your dates</h2>
        <div className="grid" style={{ marginTop: 10 }}>
          <label className="f">
            First name
            <input value={st.name} maxLength={30} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <label className="f">
            Plan starts
            <input type="date" value={st.planStart} onChange={(e) => set({ planStart: e.target.value })} />
          </label>
          <label className="f">
            Last day of lessons
            <input type="date" value={st.courseEnd} onChange={(e) => set({ courseEnd: e.target.value })} />
          </label>
          <Num label="Mock weeks: days before the LBA" value={st.mockDays} min={7} max={42} onChange={(v) => set({ mockDays: v })} />
          <Num label="Last 100: days before the LBA" value={st.last100Days} min={3} max={21} onChange={(v) => set({ last100Days: v })} />
        </div>
      </section>

      <Appearance />

      <section className="card" id="set-time">
        <h2>Study time</h2>
        <p className="sm mut" style={{ margin: '6px 0 10px', maxWidth: '75ch' }}>
          Minutes of question practice on each kind of day. School day: lessons or self-study at school. Day off: weekend, free day,
          holiday. Study day: no school (PT prep without school, after the last lesson, mock weeks).
        </p>
        <div className="grid">
          <Num
            label={`School day (${fmtMinutes(st.dayProfiles.school)})`}
            value={st.dayProfiles.school}
            max={900}
            step={15}
            onChange={(v) => setDay('school', v)}
          />
          <Num
            label={`Day off (${fmtMinutes(st.dayProfiles.off)})`}
            value={st.dayProfiles.off}
            max={900}
            step={15}
            onChange={(v) => setDay('off', v)}
          />
          <Num
            label={`Study day (${fmtMinutes(st.dayProfiles.study)})`}
            value={st.dayProfiles.study}
            max={900}
            step={15}
            onChange={(v) => setDay('study', v)}
          />
          <Num
            label="Share of the day for FreeTAS before a PT, %"
            value={Math.round(st.ptPrepShare * 100)}
            max={100}
            onChange={(v) => set({ ptPrepShare: v / 100 })}
          />
          <Num
            label="Coverage target, % of the ATPLQ filter"
            value={Math.round(st.coverageTarget * 100)}
            min={50}
            max={100}
            onChange={(v) => set({ coverageTarget: v / 100 })}
          />
          <Num
            label="Speed, % of exam time per question"
            value={Math.round(st.speed * 100)}
            min={40}
            max={300}
            step={5}
            onChange={(v) => set({ speed: v / 100 })}
          />
        </div>
        <h3 style={{ marginTop: 16 }}>Breaks</h3>
        <p className="sm mut" style={{ margin: '0 0 8px', maxWidth: '75ch' }}>
          While a set’s timer runs, it suggests a short break after a block of focus. Breaks do not count as study time.
        </p>
        <label className="f" style={{ maxWidth: 320 }}>
          Breaks in the timer
          <select value={String(st.timerBreaks ?? 50)} onChange={(e) => set({ timerBreaks: Number(e.target.value) as 0 | 25 | 50 })}>
            <option value="50">10 min after 50 min</option>
            <option value="25">5 min after 25 min</option>
            <option value="0">No break reminders</option>
          </select>
        </label>
        <h3 style={{ marginTop: 16 }}>Weekly goal</h3>
        <p className="sm mut" style={{ margin: '0 0 8px', maxWidth: '75ch' }}>
          A target of your own for each week, Monday to Sunday. This week on Today and History shows how far you are and what is left per
          day. It does not change the plan.
        </p>
        <div className="row" style={{ alignItems: 'end' }}>
          <label className="f">
            Goal
            <select
              value={st.weeklyGoal?.kind ?? ''}
              onChange={(e) => {
                const kind = e.target.value as 'minutes' | 'questions' | '';
                set({ weeklyGoal: kind ? { kind, value: kind === 'minutes' ? 600 : 500 } : undefined });
              }}
            >
              <option value="">No goal</option>
              <option value="minutes">Hours of study</option>
              <option value="questions">Questions</option>
            </select>
          </label>
          {st.weeklyGoal?.kind === 'minutes' && (
            <Num
              label="Hours a week"
              value={st.weeklyGoal.value / 60}
              min={1}
              max={80}
              step={0.5}
              onChange={(v) => set({ weeklyGoal: { kind: 'minutes', value: Math.round(v * 60) } })}
            />
          )}
          {st.weeklyGoal?.kind === 'questions' && (
            <Num
              label="Questions a week"
              value={st.weeklyGoal.value}
              min={10}
              max={10000}
              step={50}
              onChange={(v) => set({ weeklyGoal: { kind: 'questions', value: Math.round(v) } })}
            />
          )}
        </div>
      </section>

      <MotivationCard />

      <section className="card" id="set-learn">
        <h2>Learn from me</h2>
        <p className="sm mut" style={{ maxWidth: '75ch' }}>
          The planner learns from your results and plans and adjusts the next days. What it has learned is on the{' '}
          <Link to="/subjects">Progress</Link> page. Plans already fixed for today stay as they are.
        </p>
        <label className="chk" style={{ marginTop: 10 }}>
          <input
            type="checkbox"
            checked={learn.pace}
            onChange={(e) => set({ learn: { ...st.learn, pace: e.target.checked }, useMeasuredSpeed: e.target.checked })}
          />
          My pace per subject: set sizes follow how long you really take{' '}
          {sp
            ? `(${Math.round(sp.factor * 100)} % of exam time, from ${sp.sets} timed sets)`
            : '(save minutes with your sets to measure it)'}
        </label>
        <label className="chk">
          <input type="checkbox" checked={learn.weekdays} onChange={(e) => set({ learn: { ...st.learn, weekdays: e.target.checked } })} />
          What I really do per weekday: plan less on days I usually do less, the rest on other days
        </label>
        <label className="chk">
          <input type="checkbox" checked={learn.timeOfDay} onChange={(e) => set({ learn: { ...st.learn, timeOfDay: e.target.checked } })} />
          My best time of day: new and hard topics when I score best
        </label>
        <label className="chk">
          <input type="checkbox" checked={learn.catchUp} onChange={(e) => set({ learn: { ...st.learn, catchUp: e.target.checked } })} />
          Catch up after missed days: a little more time on the next days (at most a quarter of a day), until it is made up
        </label>
      </section>

      <ReviewCard settings={st} onChange={set} />

      <section className="card" id="set-atplq">
        <h2>ATPLQ</h2>
        <p className="sm mut" style={{ maxWidth: '75ch' }}>
          The filters you use in ATPLQ: tick the same countries as there, several are fine. Each planned set reminds you to pick them, so
          the question counts match. Not in the list? Choose <i>Other…</i> and type the name as ATPLQ shows it.
        </p>
        <div className="grid" style={{ marginTop: 10 }}>
          <MultiChoice
            label="Country and authority"
            options={ATPLQ_COUNTRIES}
            value={atplqCountriesOf(st)}
            onChange={(v) => set({ atplqCountries: v, atplqCountry: v[0] ?? '' })}
          />
          <Choice
            label="Question filter"
            options={ATPLQ_QUESTION_FILTERS}
            value={st.atplqFilter}
            onChange={(v) => set({ atplqFilter: v })}
          />
        </div>
        <p className="sm" style={{ marginTop: 10 }}>
          <Link to="/counts">Question counts</Link>: enter how many questions each subject has with these filters.
        </p>
      </section>

      <SafariPrepare />

      <section className="card" id="set-ext">
        <h2>Browser extension</h2>
        <p className="sm mut" style={{ margin: '6px 0 10px', maxWidth: '75ch' }}>
          The ATPL Planner extension reads your progress in ATPLQ and FreeTAS while you are logged in, and hands it to this page the next
          time you open it on the same browser. No password leaves your browser. <Link to="/guide#extension">How to install it</Link>
        </p>
        <fieldset className="choice">
          <legend>How results get into the planner</legend>
          {(
            [
              [
                'ask',
                'From the extension, after I check them',
                'The extension reads ATPLQ and FreeTAS; you check and confirm what is added.',
              ],
              ['manual', 'Only what I enter myself', 'You save results on Today and History; the extension’s readings are not used.'],
            ] as const
          ).map(([k, title, text]) => (
            <label key={k} className="chk">
              <input type="radio" name="resultInput" checked={resultInputOf(st) === k} onChange={() => set({ resultInput: k })} />
              <span>
                <b>{title}</b>
                <br />
                <span className="sm mut">{text}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <ul className="sm">
          {(['atplq', 'freetas'] as const).map((b) => (
            <li key={b}>
              {BANK_LABEL[b]}: {s.lastSync[b] ? `last read ${new Date(s.lastSync[b]!).toLocaleString('en-GB')}` : 'not read yet'}
            </li>
          ))}
        </ul>
      </section>

      <SyncCard />
      <RemindersCard />

      <section className="card" id="set-backup">
        <h2>Backup</h2>
        <StorageLine />
        <div className="row" style={{ margin: '10px 0' }}>
          <button
            onClick={() => {
              setBackup(exportState(s));
              setMsg('Copy the text below and keep it somewhere safe.');
            }}
          >
            Show backup
          </button>
          <button
            onClick={() => {
              try {
                restore(backup);
                setMsg('Restored.');
              } catch (e) {
                setMsg(e instanceof Error ? e.message : 'Could not read that.');
              }
            }}
          >
            Restore from text below
          </button>
          <button
            className="danger"
            onClick={() => {
              if (
                confirm(
                  loadAccount()
                    ? 'Delete all results, exams and settings on this device? You are signed in: at the next sync your data comes back from your account. Sign out first (and remove the data there), or delete the account, to start empty.'
                    : loadGistConfig()
                      ? 'Delete all results, exams and settings on this device? Sync is on: at the next sync your data comes back from the gist. Switch sync off first to start empty.'
                      : 'Delete all results, exams and settings on this device?',
                )
              )
                reset();
            }}
          >
            Delete everything
          </button>
        </div>
        <p className="sm mut" role="status">
          {msg}
        </p>
        <textarea aria-label="Backup data" value={backup} onChange={(e) => setBackup(e.target.value)} placeholder="Backup data" />
      </section>
    </main>
  );
}

/** Light, dark or as the device is set; this device only. The switch in the top bar flips light and dark. */
function Appearance() {
  const { choice } = useTheme();
  const xmas = useXmas();
  const opts: [ThemeChoice, string][] = [
    ['system', 'Like this device'],
    ['light', 'Light'],
    ['dark', 'Dark'],
  ];
  return (
    <section className="card" id="set-look">
      <h2>Appearance</h2>
      <div className="seg" role="group" aria-label="Appearance">
        {opts.map(([v, label]) => (
          <button key={v} type="button" aria-pressed={choice === v} onClick={() => setTheme(v)}>
            {label}
          </button>
        ))}
      </div>
      <p className="sm mut">Kept on this device only. The sun and moon button at the top switches between light and dark.</p>
      {inSeason() && (
        <label className="chk" style={{ marginTop: 10 }}>
          <input type="checkbox" checked={xmas} onChange={(e) => setXmas(e.target.checked)} />
          Christmas look until 6 January: snow, lights and festive colours
        </label>
      )}
    </section>
  );
}

/** Keeping going: your own reason, and ranks, badges and the chain on or off. */
function MotivationCard() {
  const m = useStore((x) => x.settings.motivation);
  const setMotivation = useStore((x) => x.setMotivation);
  const [why, setWhy] = useState(m?.why ?? '');
  useEffect(() => setWhy(m?.why ?? ''), [m?.why]);
  const save = () => {
    const v = why.trim();
    if (v !== (m?.why ?? '')) setMotivation({ why: v || undefined });
  };
  return (
    <section className="card" id="set-motivation">
      <h2>Motivation</h2>
      <p className="sm mut" style={{ maxWidth: '75ch' }}>
        For the days it is hard to start. Your reason shows on Today when a study day stayed empty, next to a short way back in.
      </p>
      <label className="field" style={{ display: 'block', margin: '10px 0' }}>
        <span className="sm">Why you are doing this</span>
        <textarea
          rows={2}
          maxLength={200}
          value={why}
          placeholder="e.g. My own airline cockpit by 2028."
          onChange={(e) => setWhy(e.target.value)}
          onBlur={save}
          className="why-text"
        />
      </label>
      <label className="chk">
        <input type="checkbox" checked={m?.game !== false} onChange={(e) => setMotivation({ game: e.target.checked })} />
        Ranks, badges and the chain of study days on Today
      </label>
    </section>
  );
}

/** iPad and iPhone: the Safari bookmark that fills in ATPLQ's New Test form, set up once per device. */
function SafariPrepare() {
  const on = useBookmarklet();
  const [copied, setCopied] = useState<'' | 'ok' | string>('');
  const copy = async () => {
    try {
      // Safari wants the clipboard filled within the tap: hand it a promise of the text
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({ 'text/plain': bookmarkletText().then((t) => new Blob([t], { type: 'text/plain' })) }),
        ]);
      } else await navigator.clipboard.writeText(await bookmarkletText());
      setCopied('ok');
    } catch (e) {
      setCopied(e instanceof Error ? e.message : 'could not copy');
    }
  };
  return (
    <section className="card" id="set-ios">
      <h2>iPad & iPhone: Prepare in Safari</h2>
      <p className="sm mut" style={{ maxWidth: '75ch' }}>
        Without the extension, a Safari bookmark does the same: on ATPLQ’s New Test page it fills in the form for the set you prepared here.
        Set it up once on each iPad or iPhone (Safari only, not the ATPLQ app).
      </p>
      <ol className="sm ios-steps">
        <li>
          <button type="button" className="pri" onClick={copy}>
            Copy the bookmark
          </button>{' '}
          {copied === 'ok' ? <span className="ok">Copied.</span> : copied ? <span className="bad">Not copied: {copied}.</span> : null}
        </li>
        <li>
          In Safari, open any page, tap <b>Share › Add Bookmark</b>, name it <b>ATPL Prepare</b> and save it in <b>Favourites</b>.
        </li>
        <li>
          Open <b>Bookmarks › Edit</b>, tap <b>ATPL Prepare</b>, replace its address with the copied text (tap the field, clear it, paste)
          and tap <b>Done</b>.
        </li>
        <li>
          To use it: on a set here tap <b>Prepare in ATPLQ</b>. On any ATPLQ page, tap the address bar, choose <b>ATPL Prepare</b> and allow{' '}
          <b>Paste</b>: it opens New Test and fills it in. Then check the form and tap Start Test.
        </li>
      </ol>
      <p className="sm mut" style={{ maxWidth: '75ch' }}>
        Planner on your Home Screen? Links from it open in a small window without bookmarks, so Prepare only copies the set there. Open
        ATPLQ in Safari itself (keep it in a tab, or save it as a favourite too) and use the bookmark there. In such a small window, the
        Safari button at the bottom right moves the page to Safari.
      </p>
      <label className="chk">
        <input type="checkbox" checked={on} onChange={(e) => setBookmarkletOn(e.target.checked)} />I set it up on this device: show Prepare
        in ATPLQ on the sets
      </label>
    </section>
  );
}

const JUMPS: [string, string][] = [
  ...(accountsAvailable() ? ([['set-account', 'Account']] as [string, string][]) : []),
  ['set-dates', 'Dates'],
  ['set-time', 'Study time'],
  ['set-motivation', 'Motivation'],
  ['set-learn', 'Learn'],
  ['set-reviews', 'Reviews'],
  ['set-atplq', 'ATPLQ'],
  ['set-ext', 'Extension'],
  ['set-ios', 'iPad & iPhone'],
  ['set-sync', 'Sync'],
  ['set-backup', 'Backup'],
];

/** Chips to jump to a part of this long page (plain buttons: the router owns the URL hash). */
function JumpBar() {
  return (
    <nav className="jump-bar" aria-label="Parts of this page">
      {JUMPS.map(([id, label]) => (
        <button
          key={id}
          className="jump"
          onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}

/** Whether this browser keeps the data for good, or may clear it when space runs low. */
function StorageLine() {
  const [kept, ask] = useStorageKept();
  if (kept == null) return null;
  return kept ? (
    <p className="sm mut storage-line">
      <Icon name="check" className="icon inline" /> This browser keeps your data on this device for good.
    </p>
  ) : (
    <p className="sm storage-line">
      This browser may clear your data when space runs low or after weeks without a visit. Sync between devices or a backup keeps it safe.{' '}
      <button type="button" className="link" onClick={ask}>
        Ask the browser to keep it
      </button>
    </p>
  );
}
