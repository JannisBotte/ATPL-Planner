import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../../store/useStore';
import { useAccount, startAccount } from '../../sync/accountSession';
import { loadAccount } from '../../sync/accountSync';
import { syncNow, useSyncStatus } from '../../sync/autoSync';
import { closeWelcome, setToured, setWelcomed, toured, useWelcome, welcomed, type WelcomeStep } from '../welcome';
import { useDialog } from '../dialog';
import Icon, { type IconName } from './Icon';
import Logo from './Logo';
import SignInForm from './SignInForm';

/** The window that greets someone new: sign in, choose a nickname, and a short tour of how the planner works. */
export default function Welcome() {
  const step = useWelcome((s) => s.step);
  const session = useAccount();
  const status = useSyncStatus();
  const name = useStore((s) => s.settings.name);
  const set = (step: WelcomeStep | null) => (step ? useWelcome.setState({ step }) : closeWelcome());
  const after = () => (!useStore.getState().settings.name.trim() ? 'name' : !toured() ? 'tour' : null);

  // signing in needs the accounts SDK: load it when the window asks for it
  useEffect(() => {
    if (step === 'signin') void startAccount();
  }, [step]);
  // signed in: wait for the account's data, then go on
  useEffect(() => {
    if (step === 'signin' && session.user) set('loading');
  }, [step, session.user]);
  useEffect(() => {
    if (step !== 'loading') return;
    const ready = !!loadAccount()?.syncedAt || status.state === 'error' || status.state === 'offline';
    if (ready) set(after());
  }, [step, status.state, status.at]);

  const box = useRef<HTMLDivElement>(null);
  // the first sign-in and the nickname want an answer; a sign-in you opened yourself and the tour can be left
  const leave = step === 'signin' ? welcomed() : step === 'tour';
  useDialog(
    box,
    !!step,
    leave
      ? () => {
          if (step === 'tour') setToured();
          closeWelcome();
        }
      : undefined,
  );

  if (!step) return null;
  return (
    <div className="welcome-back" role="presentation">
      <div ref={box} className={`welcome card ${step}`} role="dialog" aria-modal="true" aria-labelledby="welcome-title">
        {step === 'signin' && (
          <>
            <div className="welcome-head">
              <Logo size={48} />
              <h2 id="welcome-title">Welcome to ATPL Planner</h2>
              <p className="mut">
                Your ATPL theory study, planned day by day: which questions to do, when, and how you stand for the exams.
              </p>
            </div>
            <SignInForm />
            <ul className="welcome-why sm">
              <li>
                <Icon name="cloud" /> The same plan on laptop, iPad and iPhone.
              </li>
              <li>
                <Icon name="check" /> Free. Only you can see your data.
              </li>
            </ul>
            <button
              type="button"
              className="ghost welcome-skip"
              onClick={() => {
                setWelcomed();
                set(after());
              }}
            >
              Continue without an account
            </button>
            <p className="sm mut">
              Without an account everything stays in this browser only. You can sign in later under Setup › Your account.
            </p>
          </>
        )}
        {step === 'loading' && (
          <div className="welcome-head" aria-busy="true">
            <Logo size={48} />
            <h2 id="welcome-title">Signed in</h2>
            <p className="mut">Loading your planner…</p>
          </div>
        )}
        {step === 'name' && (
          <NameStep initial={name || session.user?.name?.split(' ')[0] || ''} onDone={() => set(toured() ? null : 'tour')} />
        )}
        {step === 'tour' && <Tour onDone={() => set(null)} />}
      </div>
    </div>
  );
}

function NameStep({ initial, onDone }: { initial: string; onDone: () => void }) {
  const update = useStore((s) => s.updateSettings);
  const [nick, setNick] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <form
      className="welcome-name"
      onSubmit={(e) => {
        e.preventDefault();
        if (nick.trim()) {
          update({ name: nick.trim().slice(0, 30) });
          // to the account at once, so the next device knows it
          void syncNow();
        }
        onDone();
      }}
    >
      <div className="welcome-head">
        <Logo size={48} />
        <h2 id="welcome-title">What should we call you?</h2>
        <p className="mut">Your nickname greets you on Today.</p>
      </div>
      <label className="f">
        Nickname
        <input ref={ref} value={nick} maxLength={30} autoComplete="nickname" onChange={(e) => setNick(e.target.value)} />
      </label>
      <div className="row welcome-nav">
        <button type="button" className="ghost" onClick={onDone}>
          Skip
        </button>
        <button className="pri" type="submit">
          Continue
        </button>
      </div>
    </form>
  );
}

const TOUR: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'today',
    title: 'Your plan for each day',
    text: 'Today shows which questions to do, how many and in which mode, from your course, your timetable and your exams. If a day goes wrong, the plan adapts.',
  },
  {
    icon: 'plane',
    title: 'Practise in ATPLQ',
    text: 'Each set has a button that opens ATPLQ. With the browser extension, or its script on the iPad, the test is filled in for you and your results come back by themselves.',
  },
  {
    icon: 'setup',
    title: 'Four steps to start',
    text: 'Your dates, your exams, your timetable and the subjects you have finished. Everything can be changed later under Setup.',
  },
];

function Tour({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const navigate = useNavigate();
  const t = TOUR[i];
  const last = i === TOUR.length - 1;
  const done = () => {
    setToured();
    onDone();
    navigate('/');
  };
  return (
    <div className="tour">
      <div className="tour-icon" aria-hidden="true">
        <Icon name={t.icon} />
      </div>
      <h2 id="welcome-title">{t.title}</h2>
      <p>{t.text}</p>
      <div className="tour-dots" role="img" aria-label={`Step ${i + 1} of ${TOUR.length}`}>
        {TOUR.map((_, k) => (
          <i key={k} className={k === i ? 'on' : ''} />
        ))}
      </div>
      <div className="row welcome-nav">
        {i > 0 ? (
          <button type="button" className="ghost" onClick={() => setI(i - 1)}>
            Back
          </button>
        ) : (
          <button type="button" className="ghost" onClick={done}>
            Skip intro
          </button>
        )}
        <button type="button" className="pri" autoFocus onClick={() => (last ? done() : setI(i + 1))}>
          {last ? 'Set up my planner' : 'Next'}
        </button>
      </div>
    </div>
  );
}
