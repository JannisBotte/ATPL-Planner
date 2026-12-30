import { useStorageKept } from '../storage';
import { inSeason, setXmas, useXmas } from '../season';
import { setTheme, useTheme, type ThemeChoice } from '../theme';
import { Link } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { fmtDate, fmtMinutes } from '../../domain/dates';
import { examMinutesPerQuestion } from '../../domain/syllabus';
import { perQuestion } from '../time';
import { atplqCountriesOf, resultInputOf } from '../../domain/defaults';
import type { DayProfiles, Settings } from '../../domain/types';
import { learnSwitches, logHabits } from '../../engine/habits';
import { exportState } from '../../import/jsonBackup';
import { useSyncStatus } from '../../sync/autoSync';
import { loadAccount } from '../../sync/accountSync';
import { LINK_SINCE } from '../../link/protocol';
import { useAccount } from '../../sync/accountSession';
import { dropDevice, setTogether, useLink } from '../link';
import { openSignIn } from '../welcome';
import { loadGistConfig, saveGistConfig } from '../../sync/gistSync';
import { useStore } from '../../store/useStore';
import BookmarksCard from '../components/BookmarksCard';
import AccountCard from '../components/AccountCard';
import Hero from '../components/Hero';
import Icon from '../components/Icon';
import ReviewCard from '../components/ReviewCard';
import SetCard from '../components/SetCard';
import DateInput from '../components/DateInput';
import { usePartFromLink, usePlanner } from '../hooks';
import { BANK_LABEL } from '../labels';
import { ATPLQ_COUNTRIES, ATPLQ_QUESTION_FILTERS } from '../atplqOptions';
import {
  askForTest,
  disableReminders,
  enableReminders,
  pushSupport,
  remindersStatus,
  saveSchedule,
  showSample,
  type RemindersStatus,
  standalone,
} from '../push';
import { goToPart } from '../scroll';
import { useExtensionInfo } from '../version';

/** Quarter hours up to two hours, then half hours up to twelve. */
const TIMES = [...Array.from({ length: 9 }, (_, i) => i * 15), ...Array.from({ length: 20 }, (_, i) => 150 + i * 30)];

/** Minutes a day, picked as a time ("2 h 30 min"). A value of your own from before stays in the list. */
function TimeSelect({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const all = TIMES.includes(value) ? TIMES : [...TIMES, value].sort((a, b) => a - b);
  return (
    <label className="f">
      {label}
      <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {all.map((m) => (
          <option key={m} value={m}>
            {m ? fmtMinutes(m) : 'No practice'}
          </option>
        ))}
      </select>
    </label>
  );
}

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

/** GitHub gist sync, from before accounts: only shown on a device that still has it, to move it to an account. */
function SyncCard() {
  // re-read after each sync: the first account sync switches GitHub sync off
  useSyncStatus((st) => st.at);
  const [, redraw] = useState(0);
  if (!loadGistConfig()) return null;
  return (
    <SetCard id="set-sync" title="GitHub sync (old)" className="sync-card">
      <p className="sm" style={{ maxWidth: '75ch' }}>
        This device still syncs through your GitHub gist, the way the planner worked before accounts. Sign in above with your account: the
        first time, everything from this device goes into it, and GitHub sync then switches off here by itself.
      </p>
      <div className="row">
        <button
          className="danger"
          onClick={() => {
            saveGistConfig(null);
            redraw((n) => n + 1);
            useSyncStatus.setState({ state: loadAccount() ? 'ok' : 'off', message: undefined });
          }}
        >
          Switch GitHub sync off now
        </button>
      </div>
    </SetCard>
  );
}

/** The latest time a reminder can have: the service looks every 5 minutes, and a later one would miss its day. */
const LATEST = 23 * 60 + 55;
/** Minutes since midnight as "18:05", and back (null while the field is empty). */
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const minutesOf = (v: string) => (/^\d{2}:\d{2}/.test(v) ? Math.min(Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5)), LATEST) : null);
const clockList = (ts: number[]) =>
  ts
    .map(clock)
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1');
const sortedTimes = (ts: number[]) => [...new Set(ts)].sort((a, b) => a - b);

const MAX_TIMES = 8;

function RemindersCard() {
  const sync = useSyncStatus();
  const user = useAccount((a) => a.user);
  const support = pushSupport();
  const [status, setStatus] = useState<RemindersStatus | null>(null);
  const [times, putTimes] = useState<number[]>([18 * 60]);
  const [morning, putMorning] = useState<number | undefined>(8 * 60);
  // times changed here and not saved yet: a sync in the meantime leaves them alone
  const edited = useRef(false);
  const setTimes = (v: number[]) => ((edited.current = true), putTimes(v));
  const setMorning = (v: number | undefined) => ((edited.current = true), putMorning(v));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const ready = !!user;

  useEffect(() => {
    if (!ready) return;
    let live = true;
    remindersStatus()
      .then((r) => {
        if (!live) return;
        setStatus(r);
        if (r.schedule && !edited.current) {
          putTimes(r.schedule.times);
          putMorning(r.schedule.morning);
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
  const changed = !!sched && (sortedTimes(times).join() !== sched.times.join() || morning !== sched.morning);
  const others = status?.devices.filter((d) => d.id !== here?.id) ?? [];

  return (
    <SetCard
      id="set-remind"
      title="Reminders"
      now={here ? 'on' : status ? 'off here' : user === null ? 'needs an account' : ''}
      className="remind-card"
    >
      <p className="sm mut" style={{ maxWidth: '75ch' }}>
        At the times you pick, a notification names the sets still open. None on rest days or once everything is done. The times count for
        all your devices; turn reminders on once on each. A message can come a few minutes late.
      </p>
      {user === null ? (
        <p className="sm">
          <a href="#set-account" onClick={(e) => (e.preventDefault(), goToPart('set-account'))}>
            Sign in
          </a>{' '}
          first: reminders are kept in your account.
        </p>
      ) : !ready ? (
        <p className="sm">Loading…</p>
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
                On every device with reminders at {clockList(sched.times)}
                {sched.morning !== undefined && <>, a preview of the day at {clock(sched.morning)}</>}.{' '}
              </>
            ) : null}
            {here ? <b>On on this {here.label}.</b> : <b>Off on this device.</b>}
          </p>
          <div className="f">
            <span className="sm">Remind me at</span>
            <div className="remind-times" role="group" aria-label="Reminder times">
              {times.map((m, i) => (
                <span key={i} className="remind-time">
                  <input
                    type="time"
                    aria-label={`Reminder ${i + 1}`}
                    value={clock(m)}
                    disabled={busy}
                    onChange={(e) => {
                      const v = minutesOf(e.target.value);
                      if (v != null) setTimes(times.map((x, j) => (j === i ? v : x)));
                    }}
                  />
                  {times.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove ${clock(m)}`}
                      disabled={busy}
                      onClick={() => setTimes(times.filter((_, j) => j !== i))}
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
              {times.length < MAX_TIMES && (
                <button type="button" disabled={busy} onClick={() => setTimes([...times, Math.min(Math.max(...times) + 60, LATEST)])}>
                  <Icon name="plus" /> Add a time
                </button>
              )}
            </div>
          </div>
          <div className="f">
            <label className="remind-morning">
              <input
                type="checkbox"
                checked={morning !== undefined}
                disabled={busy}
                onChange={(e) => setMorning(e.target.checked ? 8 * 60 : undefined)}
              />{' '}
              Morning preview
            </label>
            {morning !== undefined && (
              <span className="remind-time">
                <input
                  type="time"
                  aria-label="Morning preview time"
                  value={clock(morning)}
                  disabled={busy}
                  onChange={(e) => {
                    const v = minutesOf(e.target.value);
                    if (v != null) setMorning(v);
                  }}
                />
              </span>
            )}
          </div>
          <div className="row">
            {!here && (
              <button
                className="pri"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await enableReminders(times, morning);
                    edited.current = false;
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
                onClick={() =>
                  void run(async () => (await saveSchedule(times, morning), (edited.current = false), 'Saved for all your devices.'))
                }
              >
                Save for all devices
              </button>
            )}
            {here ? (
              <button
                disabled={busy}
                onClick={() =>
                  void run(
                    async () => (
                      await askForTest(),
                      'Test on its way: it reaches every device with reminders within about 5 minutes. You can close the planner.'
                    ),
                  )
                }
              >
                Send a test
              </button>
            ) : (
              <button disabled={busy} onClick={() => void run(async () => (await showSample(), 'A sample notification was shown.'))}>
                Show a sample
              </button>
            )}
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
    </SetCard>
  );
}

export default function SettingsPage() {
  usePartFromLink();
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
        <p className="lede">Changes count at once, on all your devices with an account.</p>
      </Hero>
      <div className="set-folds">
        <div className="set-body">
          <p className="set-group">You</p>
          <AccountCard />

          <SetCard id="set-dates" title="You and your dates" now={st.name}>
            <div className="grid" style={{ marginTop: 10 }}>
              <label className="f">
                Nickname
                <input value={st.name} maxLength={30} onChange={(e) => set({ name: e.target.value })} />
              </label>
              <label className="f">
                Plan starts
                <DateInput value={st.planStart} onChange={(planStart) => set({ planStart })} />
              </label>
              <label className="f">
                Last day of lessons
                <DateInput value={st.courseEnd} onChange={(courseEnd) => set({ courseEnd })} />
              </label>
              <Num label="Mock weeks: days before the LBA" value={st.mockDays} min={7} max={42} onChange={(v) => set({ mockDays: v })} />
              <Num
                label="Last 100: days before the LBA"
                value={st.last100Days}
                min={3}
                max={21}
                onChange={(v) => set({ last100Days: v })}
              />
            </div>
          </SetCard>

          <Appearance />

          <p className="set-group">Planning</p>
          <SetCard
            id="set-time"
            title="Study time"
            now={[st.dayProfiles.school, st.dayProfiles.off, st.dayProfiles.study].map(fmtMinutes).join(' · ')}
          >
            <p className="sm mut" style={{ margin: '6px 0 10px', maxWidth: '75ch' }}>
              Time for questions on each kind of day. A day off is a weekend or holiday, a study day has no school but is for studying (PT
              prep, mock weeks).
            </p>
            <div className="grid">
              <TimeSelect label="School day" value={st.dayProfiles.school} onChange={(v) => setDay('school', v)} />
              <TimeSelect label="Day off" value={st.dayProfiles.off} onChange={(v) => setDay('off', v)} />
              <TimeSelect label="Study day" value={st.dayProfiles.study} onChange={(v) => setDay('study', v)} />
            </div>
            <div className="grid set-two">
              <div>
                <h3>Breaks</h3>
                <label className="f">
                  The timer suggests one
                  <select
                    value={String(st.timerBreaks ?? 50)}
                    onChange={(e) => set({ timerBreaks: Number(e.target.value) as 0 | 25 | 50 })}
                  >
                    <option value="50">10 min after 50 min</option>
                    <option value="25">5 min after 25 min</option>
                    <option value="0">No break reminders</option>
                  </select>
                </label>
              </div>
              <div>
                <h3>Weekly goal</h3>
                <div className="row" style={{ alignItems: 'end' }}>
                  <label className="f grow">
                    Shown on Today, the plan stays the same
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
              </div>
            </div>
            <details className="set-fine">
              <summary>Fine tuning</summary>
              <div className="grid">
                <Num
                  label="Share of the day for FreeTAS before a PT, % (more when questions are left)"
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
                  label={`Speed, % of the exam’s time (in MET ${perQuestion(st.speed * examMinutesPerQuestion('050'))} a question)`}
                  value={Math.round(st.speed * 100)}
                  min={40}
                  max={300}
                  step={5}
                  onChange={(v) => set({ speed: v / 100 })}
                />
              </div>
            </details>
          </SetCard>

          <MotivationCard />

          <SetCard
            id="set-learn"
            title="Learn from me"
            now={`${Object.values(learn).filter(Boolean).length} of ${Object.values(learn).length} on`}
          >
            <p className="sm mut" style={{ maxWidth: '75ch' }}>
              The next days follow your results. What the planner has learned is on <Link to="/subjects">Progress</Link>.
            </p>
            <div className="learn-list">
              <label className="chk learn">
                <input
                  type="checkbox"
                  checked={learn.pace}
                  onChange={(e) => set({ learn: { ...st.learn, pace: e.target.checked }, useMeasuredSpeed: e.target.checked })}
                />
                <span>
                  <b>My pace</b>{' '}
                  <span className="mut">
                    Set sizes follow the time you really take{' '}
                    {sp
                      ? `(${Math.round(sp.factor * 100)} % of exam time, from ${sp.sets} timed sets)`
                      : '(save minutes with your sets to measure it)'}
                  </span>
                </span>
              </label>
              <label className="chk learn">
                <input
                  type="checkbox"
                  checked={learn.weekdays}
                  onChange={(e) => set({ learn: { ...st.learn, weekdays: e.target.checked } })}
                />
                <span>
                  <b>My weekdays</b> <span className="mut">Less on days I usually do less, the rest on other days</span>
                </span>
              </label>
              <label className="chk learn">
                <input
                  type="checkbox"
                  checked={learn.timeOfDay}
                  onChange={(e) => set({ learn: { ...st.learn, timeOfDay: e.target.checked } })}
                />
                <span>
                  <b>My best time of day</b> <span className="mut">New and hard topics when I score best and am still fresh</span>
                </span>
              </label>
              <label className="chk learn">
                <input
                  type="checkbox"
                  checked={learn.catchUp}
                  onChange={(e) => set({ learn: { ...st.learn, catchUp: e.target.checked } })}
                />
                <span>
                  <b>Catching up</b> <span className="mut">After missed days up to a quarter more a day, until it is made up</span>
                </span>
              </label>
              <label className="chk learn">
                <input type="checkbox" checked={learn.memory} onChange={(e) => set({ learn: { ...st.learn, memory: e.target.checked } })} />
                <span>
                  <b>My memory</b>{' '}
                  <span className="mut">Reviews sooner where I forget quickly, later where it sticks (not with gaps of your own)</span>
                </span>
              </label>
            </div>
          </SetCard>

          <ReviewCard settings={st} onChange={set} />

          <p className="set-group">Question banks</p>
          <SetCard id="set-atplq" title="ATPLQ" now={atplqCountriesOf(st).join(', ')}>
            <p className="sm mut" style={{ maxWidth: '75ch' }}>
              The filters you use in ATPLQ: tick the same countries as there, several are fine. Each planned set reminds you to pick them,
              so the question counts match. Not in the list? Choose <i>Other…</i> and type the name as ATPLQ shows it.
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
          </SetCard>

          <BookmarksCard settings={st} onChange={set} />

          <SafariConnect />

          <Together />

          <SetCard
            id="set-ext"
            title="Browser extension"
            now={resultInputOf(st) === 'manual' ? 'not used' : s.lastSync.atplq ? `read ${fmtDate(s.lastSync.atplq.slice(0, 10))}` : ''}
          >
            <p className="sm mut" style={{ margin: '6px 0 10px', maxWidth: '75ch' }}>
              The ATPL Planner extension reads your progress in ATPLQ and FreeTAS while you are logged in, and hands it to this page the
              next time you open it on the same browser. No password leaves your browser.{' '}
              <Link to="/guide#extension">How to install it</Link>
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
          </SetCard>

          <p className="set-group">Reminders and data</p>
          <SyncCard />
          <RemindersCard />

          <SetCard id="set-backup" title="Backup" now={loadAccount() ? 'kept in your account' : 'only in this browser'}>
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
          </SetCard>
        </div>
      </div>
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
    <SetCard id="set-look" title="Appearance" now={opts.find(([v]) => v === choice)?.[1]}>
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
    </SetCard>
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
    <SetCard id="set-motivation" title="Motivation" now={m?.why || (m?.game === false ? 'ranks and flights off' : 'ranks and flights on')}>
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
        Ranks, badges, your flights, the chain of study days, and a joke now and then when a result asks for one
      </label>
    </SetCard>
  );
}

const USERSCRIPTS_APP = 'https://apps.apple.com/app/userscripts/id1463298887';
const SAFARI_SCRIPT = `${import.meta.env.BASE_URL}atpl-planner.user.js`;

/** iPad and iPhone: the same connection as on the laptop, as a script in the free app Userscripts, set up once per device. */
function SafariConnect() {
  const version = useExtensionInfo((x) => x.version);
  const safari = useExtensionInfo((x) => x.safari);
  const on = !!version && !!safari;
  const app = standalone();
  // set up in Safari on some device: the account knows
  const elsewhere = useStore((x) => x.settings.safariScript);
  return (
    <SetCard
      id="set-ios"
      title={<>iPad & iPhone {on && <span className="tag conn-on">Connected</span>}</>}
      now={on ? '' : elsewhere ? 'set up in Safari' : 'not set up'}
    >
      <p className="sm mut" style={{ maxWidth: '75ch' }}>
        Connects ATPLQ in Safari to the planner, like the extension on a laptop: <b>Prepare in ATPLQ</b> fills in New Test for you, and
        finished tests come back with their scores. It runs in <b>Userscripts</b>, a free app. Set it up once per device.
      </p>
      {on ? (
        <p className="sm">
          Everything is set up here. After a test, switch to your open planner tab: the result is there. For the planner on your Home
          Screen, switch on <Link to="/settings#set-together">Second screen</Link>: results then get there by themselves.
        </p>
      ) : (
        <>
          {app && (
            <p className="sm">
              Do this in Safari, not in the Home Screen app: open <b>{location.host}</b> there and come back to this page.
            </p>
          )}
          <ol className="sm ios-steps">
            <li>
              Install{' '}
              <a href={USERSCRIPTS_APP} target="_blank" rel="noopener noreferrer">
                Userscripts from the App Store
              </a>{' '}
              and open it once.
            </li>
            <li>
              In the iPad’s or iPhone’s <b>Settings › Apps › Safari › Extensions › Userscripts</b>: turn it on. Under its permissions,
              choose <b>Allow</b> for {location.host}, atplquestions.com and freetas.ai.studio (Safari can also ask you for each when you
              open it).
            </li>
            <li>
              In Safari, <a href={SAFARI_SCRIPT}>open the planner’s script</a>. Tap the extensions button in the address bar, then{' '}
              <b>Userscripts</b>, then the line that offers to install it, and <b>Install</b>.
            </li>
            <li>
              Come back here and reload the page: <b>Connected</b> appears above.
            </li>
          </ol>
          <p className="sm mut" style={{ maxWidth: '75ch' }}>
            Works in Safari, not in the ATPLQ app. Use the planner on your Home Screen? With an account it gets the button too, and results
            you add in Safari appear there. The script talks only to your planner and never sees a password.
          </p>
        </>
      )}
    </SetCard>
  );
}

/** Your devices as one: ATPLQ on one, the planner on another, either way round (src/link/). */
function Together() {
  const on = useStore((x) => x.settings.together) === true;
  const user = useAccount((a) => a.user);
  const { ok, devices, screens } = useLink();
  const here = useExtensionInfo((x) => x.linked?.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = (v: boolean) => {
    setBusy(true);
    setError('');
    setTogether(v)
      .catch(() => setError('That needs a connection. Try again in a moment.'))
      .finally(() => setBusy(false));
  };
  return (
    <SetCard
      id="set-together"
      title={<>Second screen {on && user && screens.length > 0 && <span className="tag conn-on">ATPLQ open on {screens[0].name}</span>}</>}
      now={on && user ? (devices.length ? `${devices.length} ${devices.length === 1 ? 'device' : 'devices'}` : 'on') : 'off'}
    >
      <p className="sm mut" style={{ maxWidth: '75ch' }}>
        Planner on one device, ATPLQ on another, and you can swap them any time. <b>Prepare</b> fills in New Test where ATPLQ is open, and
        finished tests come back to the planner by themselves. On a single iPad or iPhone, too: from Safari straight to the planner on your
        Home Screen.
      </p>
      {!user ? (
        <p className="sm">
          Needs an account.{' '}
          <button type="button" className="link" onClick={openSignIn}>
            Sign in
          </button>
        </p>
      ) : (
        <>
          <label className="chk">
            <input type="checkbox" checked={on} disabled={busy} onChange={(e) => change(e.target.checked)} />
            <b>Use my devices together</b>
          </label>
          {error && (
            <p className="sm error" role="alert">
              {error}
            </p>
          )}
          {on && (
            <>
              <ul className="together sm">
                {devices.map((d) => {
                  const s = screens.find((x) => x.id === d.id);
                  return (
                    <li key={d.id}>
                      <b>{d.name}</b>
                      {d.id === here && <span className="tag">this one</span>}
                      <span className="mut">{s ? (s.state === 'test' ? 'in a test' : 'ATPLQ open') : 'ATPLQ not in front'}</span>
                      <button type="button" className="link" onClick={() => dropDevice(d.id)} aria-label={`Remove ${d.name}`}>
                        Remove
                      </button>
                    </li>
                  );
                })}
                {!devices.length && <li className="mut">{ok === false ? 'No connection right now.' : 'No device with ATPLQ yet.'}</li>}
              </ul>
              <p className="sm mut" style={{ maxWidth: '75ch' }}>
                To add a device, open the planner once in the browser you use for ATPLQ there (on iPad and iPhone in Safari), signed in to
                this account, with the extension or Safari script {LINK_SINCE} or newer. Then keep ATPLQ in front on one device and the
                planner on the other.
              </p>
            </>
          )}
        </>
      )}
    </SetCard>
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
      This browser may clear your data when space runs low or after weeks without a visit. Your account or a backup keeps it safe.{' '}
      <button type="button" className="link" onClick={ask}>
        Ask the browser to keep it
      </button>
    </p>
  );
}
