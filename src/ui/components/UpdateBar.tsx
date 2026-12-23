import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BUILD, compareVersions, useExtensionInfo, useUpdateCheck } from '../version';
import Icon from './Icon';

const SAFARI_SCRIPT = `${import.meta.env.BASE_URL}atpl-planner.user.js`;
const EXTENSION_ZIP = `${import.meta.env.BASE_URL}atpl-planner-extension.zip`;

/** Tells you when the planner or the browser extension has a newer version. */
export default function UpdateBar() {
  const latest = useUpdateCheck();
  const ext = useExtensionInfo((s) => s.version);
  const safari = useExtensionInfo((s) => s.safari);
  const [hideExt, setHideExt] = useState(false);
  const extOld = !!ext && compareVersions(ext, (latest ?? BUILD).extension) < 0;
  if (!latest && (!extOld || hideExt)) return null;
  return (
    <div className="syncbar">
      {latest && (
        <div className="callout ok">
          <Icon name="refresh" />
          <div className="grow">
            <b>A new version of the planner is ready</b> ({latest.version}, {latest.commit}). Your data stays as it is.
          </div>
          <button className="pri" onClick={() => location.reload()}>
            Reload now
          </button>
        </div>
      )}
      {extOld && !hideExt && (
        <div className="callout warn">
          <Icon name="alert" />
          <div className="grow">
            {safari ? (
              <>
                <b>The Safari script has an update</b> ({ext}; {(latest ?? BUILD).extension} is ready). <a href={SAFARI_SCRIPT}>Open it</a>,
                tap the extensions button in the address bar, then <b>Userscripts</b>, and install it again.
              </>
            ) : (
              <>
                <b>Your browser extension is out of date</b> ({ext}; {(latest ?? BUILD).extension} is ready).{' '}
                <a href={EXTENSION_ZIP} download>
                  Download it
                </a>
                , replace the folder’s contents and press the reload arrow on its card in the extensions page.{' '}
                <Link to="/guide#extension">How</Link>
              </>
            )}
          </div>
          <button className="ghost" onClick={() => setHideExt(true)}>
            Later
          </button>
        </div>
      )}
    </div>
  );
}
