import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Hero from '../components/Hero';

/** Built by the deploy workflow next to the site (see .github/workflows/deploy.yml). */
const EXTENSION_ZIP = `${import.meta.env.BASE_URL}atpl-planner-extension.zip`;

const SECTIONS: [string, string][] = [
  ['start', 'Set up in 10 minutes'],
  ['daily', 'Your daily routine'],
  ['pages', 'What each page does'],
  ['extension', 'Browser extension'],
  ['sync', 'Laptop, iPad and iPhone'],
  ['backup', 'Backup'],
  ['help', 'Questions and problems'],
];

export default function Guide() {
  const { hash } = useLocation();
  // links like /guide#extension open the guide at that section
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash]);
  return (
    <main className="guide">
      <Hero>
        <h1>How to use the ATPL Planner</h1>
        <p className="lede">
          The planner tells you every day what to practise in ATPLQ and FreeTAS: which subject, which topic, which filter to click and how
          many questions. It plans around your exams, your timetable and your results.
        </p>
      </Hero>

      <nav className="card toc" aria-label="Contents">
        <ol>
          {SECTIONS.map(([id, t]) => (
            <li key={id}>
              <a href={`#${id}`} onClick={(e) => jump(e, id)}>
                {t}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <section className="card" id="start">
        <h2>1. Set up in 10 minutes</h2>
        <p>Do this once on the device you use most (normally your laptop).</p>
        <ol className="big">
          <li>
            <b>
              <Link to="/settings">Settings</Link> → You and your dates:
            </b>{' '}
            your name, the day you start planning and the last day of the course.
          </li>
          <li>
            <b>
              <Link to="/settings">Settings</Link> → Study time:
            </b>{' '}
            how long you can study on a school day, a day off and a full study day. Be honest; the plan fills exactly this time.
          </li>
          <li>
            <b>
              <Link to="/settings">Settings</Link> → ATPLQ:
            </b>{' '}
            the country and question filter you use in ATPLQ (for example <i>Germany (LBA)</i> and <i>Only real exam questions</i>). The
            click instructions use them.
          </li>
          <li>
            <b>
              <Link to="/exams">Exams</Link>:
            </b>{' '}
            add every progress test with <b>+ Progress test</b> and every LBA day with <b>+ LBA exam day</b>, each with its subjects. For a
            progress test, say how many prep days you get and whether there is school during them.
          </li>
          <li>
            <b>
              <Link to="/subjects">Subjects</Link>:
            </b>{' '}
            mark each subject as <i>Finished</i>, <i>In class now</i> or <i>To come</i>. Subjects still to come only get questions once they
            have been taught.
          </li>
          <li>
            <b>
              <Link to="/timetable">Timetable</Link>:
            </b>{' '}
            add your lessons, self-study and free days with <b>+ Add lesson or free day</b>. A lesson unlocks its topics and brings a short
            review the next day.
          </li>
          <li>
            Optional but recommended: install the <a href="#extension">browser extension</a> and set up{' '}
            <a href="#sync">sync with your iPad</a>.
          </li>
        </ol>
        <p className="mut sm">
          The checklist on <Link to="/">Today</Link> shows which of these steps are still open.
        </p>
      </section>

      <section className="card" id="daily">
        <h2>2. Your daily routine</h2>
        <ol className="big">
          <li>
            Open <Link to="/">Today</Link>. You see a list of question sets, most important first.
          </li>
          <li>
            Work through each set. Every card says:
            <ul>
              <li>
                the <b>bank</b> (ATPLQ or FreeTAS) and the <b>kind of set</b>: new questions, review, wrong answers, mixed, mock exam or
                last 100
              </li>
              <li>
                the <b>subject</b> and <b>how many questions</b>, with the time it should take
              </li>
              <li>
                <b>numbered steps</b>: exactly what to click, e.g. <i>Open ATPLQ › MET</i>, <i>Topic 050-09</i>, <i>My progress: Unseen</i>
              </li>
              <li>
                <b>Why today</b>: the reason the planner chose it
              </li>
            </ul>
          </li>
          <li>
            After a set, enter <b>Done</b> (questions answered) and <b>Result %</b>, optionally <b>Minutes</b>, and press <b>Save result</b>
            . With the extension, ATPLQ and FreeTAS results also arrive by themselves the next time you open the planner.
          </li>
          <li>
            Did something extra? Add it under <b>Extra questions</b> at the bottom of Today so the planner knows.
          </li>
        </ol>
        <div className="tip">
          <b>Good to know</b>
          <ul>
            <li>
              Today’s plan is fixed for the day, so it doesn’t change under your hands. After changing exams, subjects or settings, press{' '}
              <b>Rebuild today’s plan</b>. Future days always update by themselves.
            </li>
            <li>
              Results drive the plan: below 75 % a topic comes back the next day, from 85 % the gaps get longer (1, 3, 7, 14, 30 days).
              Saving results is what makes the plan good.
            </li>
            <li>The minutes you save teach the planner your real speed (Settings → “Use my measured speed”).</li>
          </ul>
        </div>
      </section>

      <section className="card" id="pages">
        <h2>3. What each page does</h2>
        <dl>
          <dt>
            <Link to="/">Today</Link>
          </dt>
          <dd>Today’s sets with click instructions, saving results, extra questions.</dd>
          <dt>
            <Link to="/calendar">Calendar</Link>
          </dt>
          <dd>
            The coming 2, 4 or 8 weeks: exams, lessons, phase and load per day. Click a day to see its plan. With <b>Plan rest days</b> you
            tap days off; the planner moves their work to other days.
          </dd>
          <dt>
            <Link to="/subjects">Subjects</Link>
          </dt>
          <dd>Coverage and score per subject and topic, and whether a subject is exam-ready (85 % and up).</dd>
          <dt>
            <Link to="/exams">Exams</Link>
          </dt>
          <dd>
            Progress tests and LBA exam days. Before a progress test the plan puts FreeTAS first; before the LBA come mock exams and the
            last 100.
          </dd>
          <dt>
            <Link to="/timetable">Timetable</Link>
          </dt>
          <dd>Lessons, self-study days, free days and holidays. They decide how much time you have each day.</dd>
          <dt>
            <Link to="/settings">Settings</Link>
          </dt>
          <dd>Dates, study time, speed, ATPLQ filters, extension status, sync and backup.</dd>
        </dl>
      </section>

      <section className="card" id="extension">
        <h2>4. Browser extension</h2>
        <p>
          The extension reads your progress in ATPLQ and FreeTAS while you are logged in there, and hands it to the planner the next time
          you open it in the same browser. You don’t type anything in. Your passwords never leave your browser, and the extension sends data
          nowhere except to this planner page.
        </p>
        <p>
          It works in <b>Chrome, Edge and Firefox on a computer</b>. Browsers on iPad and iPhone can’t run it; there you use{' '}
          <a href="#sync">sync</a>.
        </p>
        <p>
          <a className="btn pri" href={EXTENSION_ZIP} download>
            Download the extension (.zip)
          </a>
        </p>

        <h3>Install in Chrome or Edge</h3>
        <ol className="big">
          <li>
            Download the zip above and <b>unzip</b> it into a folder you keep, for example <code>Documents/atpl-planner-extension</code>.
            Don’t delete the folder afterwards; the browser loads the extension from it.
          </li>
          <li>
            Open <code>chrome://extensions</code> (Edge: <code>edge://extensions</code>) by typing it into the address bar.
          </li>
          <li>
            Switch on <b>Developer mode</b> (top right in Chrome, left side in Edge).
          </li>
          <li>
            Click <b>Load unpacked</b> and choose the unzipped folder (the one that contains <code>manifest.json</code>).
          </li>
          <li>
            Click the puzzle icon in the toolbar and <b>pin</b> “ATPL Planner Sync”, so you can see its status.
          </li>
        </ol>
        <p className="mut sm">
          Chrome may show a note about developer-mode extensions when it starts. That is normal for extensions not installed from the store;
          close it.
        </p>

        <h3>Install in Firefox</h3>
        <ol className="big">
          <li>Download and unzip the extension as above.</li>
          <li>
            Open <code>about:debugging#/runtime/this-firefox</code>.
          </li>
          <li>
            Click <b>Load Temporary Add-on…</b> and choose <code>manifest.json</code> in the unzipped folder.
          </li>
        </ol>
        <p className="mut sm">
          Firefox removes temporary add-ons when it closes, so you repeat step 3 after each restart. Chrome or Edge are easier.
        </p>

        <h3>Use it</h3>
        <ol className="big">
          <li>Log in to ATPLQ and FreeTAS as usual.</li>
          <li>
            Open the pages that show your progress per topic and subtopic (in ATPLQ the statistics or <i>My progress</i> page of a subject).
            The extension reads them in the background, also when you switch subjects.
          </li>
          <li>Click the extension icon: it shows when each bank was last read and how many rows are waiting.</li>
          <li>
            Open the planner in the same browser. It picks the data up, and <Link to="/settings">Settings → Browser extension</Link> shows
            the time of the last read.
          </li>
        </ol>
        <div className="tip">
          <b>Status of the readers</b>
          <p>
            The extension recognises rows that show a syllabus code with your counts, like <code>050-09-01 … 40 / 115 … 82 %</code>. The
            exact layout of the ATPLQ and FreeTAS pages still has to be taught to it, as do FreeTAS exam dates and the timetable. Until
            “last read” appears in Settings, save your results by hand on Today.
          </p>
        </div>

        <h3>Update the extension</h3>
        <p>
          Download the zip again, replace the contents of your folder with it, then press the reload arrow on the extension’s card in{' '}
          <code>chrome://extensions</code>.
        </p>
      </section>

      <section className="card" id="sync">
        <h2>5. Laptop, iPad and iPhone</h2>
        <p>
          Your data lives in the browser you use. To see the same plan on several devices, the planner keeps a copy in a <b>private gist</b>{' '}
          (a small private file) in your GitHub account. You need a free GitHub account for this.
        </p>
        <h3>Create a token (once)</h3>
        <ol className="big">
          <li>
            On GitHub, open <b>Settings → Developer settings → Personal access tokens → Tokens (classic)</b> and choose{' '}
            <b>Generate new token (classic)</b>.
          </li>
          <li>
            Name it “ATPL Planner”, pick an expiry date, and tick <b>only</b> the scope <b>gist</b>. Nothing else.
          </li>
          <li>Generate it and copy the token. GitHub shows it only once.</li>
        </ol>
        <h3>Connect each device</h3>
        <ol className="big">
          <li>
            Open <Link to="/settings">Settings → Sync between devices</Link>, paste the token and press <b>Connect and sync</b>.
          </li>
          <li>
            Do the same on your iPad and iPhone (Safari). Tip: in Safari use <b>Share → Add to Home Screen</b>, then the planner opens like
            an app.
          </li>
          <li>
            Press <b>Sync now</b> when you start and when you finish studying on a device. Results from both devices are combined.
          </li>
        </ol>
        <p className="mut sm">
          Keep the token to yourself: don’t send it in chats or emails. It stays in the browser where you entered it and is never part of a
          backup. If it leaks, delete it on GitHub and create a new one.
        </p>
      </section>

      <section className="card" id="backup">
        <h2>6. Backup</h2>
        <p>
          Clearing the browser’s website data deletes the planner’s data on that device. Now and then, open{' '}
          <Link to="/settings">Settings → Backup</Link>, press <b>Show backup</b>, and save the text in a file. To bring it back, paste the
          text into the box and press <b>Restore from text below</b>. With sync switched on, the gist is a second copy.
        </p>
      </section>

      <section className="card" id="help">
        <h2>7. Questions and problems</h2>
        <dl>
          <dt>Today shows nothing to do.</dt>
          <dd>
            Check that you added at least one LBA exam day, that your planning start date has passed, and that the subjects are not all
            marked <i>To come</i>. Rest days and exam days are free on purpose.
          </dd>
          <dt>The plan is too much or too little.</dt>
          <dd>Change the study time per day type in Settings, then press Rebuild today’s plan.</dd>
          <dt>The click instructions don’t match ATPLQ.</dt>
          <dd>Check the country and question filter in Settings → ATPLQ.</dd>
          <dt>The extension says “not read yet”.</dt>
          <dd>
            Open a progress page with topic numbers in ATPLQ or FreeTAS and wait a few seconds. If it still doesn’t read anything, the page
            layout isn’t known yet (see Status of the readers); save results by hand meanwhile.
          </dd>
          <dt>The planner doesn’t pick up the extension’s data.</dt>
          <dd>Open the planner in the same browser and profile where the extension is installed, and reload the page.</dd>
          <dt>My iPad shows old data.</dt>
          <dd>Press Sync now on the device where you studied, then on the iPad.</dd>
        </dl>
      </section>
    </main>
  );
}

/** HashRouter owns the URL hash, so scroll to a section by hand. */
function jump(e: React.MouseEvent, id: string) {
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
