import { useState } from 'react';
import { Link } from 'react-router-dom';
import { today } from '../../domain/dates';
import { useAccount } from '../../sync/accountSession';
import Icon from './Icon';

const NEW_HOME = 'https://atpl-planner.web.app/';
const OLD_HOST = 'jannisbotte.github.io';
const LATER = 'atplPlanner.moveLater';

/** At the old address only: where the planner is now, and how to take everything along. "Later" hides it for the day. */
export default function MoveNote() {
  const user = useAccount((s) => s.user);
  const [later, setLater] = useState(() => localStorage.getItem(LATER));
  // undefined: the account is still being looked up
  if (location.hostname !== OLD_HOST || user === undefined || later === today()) return null;
  const reminders = !!localStorage.getItem('atplPlanner.push');
  return (
    <div className="syncbar">
      <div className="callout ok">
        <Icon name="info" />
        <div className="grow">
          <b>The planner has a new address:</b> <a href={NEW_HOME}>atpl-planner.web.app</a>.{' '}
          {user ? (
            <>Sign in there with the same account and your data is there.</>
          ) : (
            <>
              Your data is only in this browser: create a free account in <Link to="/settings#set-account">Settings</Link> first, then sign
              in there with it.
            </>
          )}
          {reminders && (
            <>
              {' '}
              Turn reminders off here in <Link to="/settings#set-remind">Settings</Link> and on again there, or they come twice.
            </>
          )}{' '}
          On a phone or tablet, add the new address to your Home Screen.
        </div>
        <button
          className="ghost"
          onClick={() => {
            localStorage.setItem(LATER, today());
            setLater(today());
          }}
        >
          Later
        </button>
      </div>
    </div>
  );
}
