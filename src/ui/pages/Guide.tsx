import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { accountsAvailable } from '../../sync/firebaseConfig';
import Hero from '../components/Hero';
import { GUIDE_SECTIONS } from '../search';

/** Built by the deploy workflow next to the site (see .github/workflows/deploy.yml). */
const EXTENSION_ZIP = `${import.meta.env.BASE_URL}atpl-planner-extension.zip`;

export default function Guide() {
  const { hash } = useLocation();
  // links like /guide#extension open the guide at that section
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash]);
  return (
    <main className="guide">
      <Hero page="/guide">
        <h1>How to use the ATPL Planner</h1>
        <p className="lede">
          The planner tells you every day what to practise in ATPLQ and FreeTAS: which subject, which topic, which filter to click and how
          many questions. It plans around your exams, your timetable and your results.
        </p>
      </Hero>

      <nav className="card toc" aria-label="Contents">
        <ol>
          {GUIDE_SECTIONS.map(([id, t]) => (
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
              <Link to="/timetable">Timetable</Link>:
            </b>{' '}
            import your timetable: paste the calendar link from FreeTAS (best, it stays up to date), or upload a calendar file or a PDF.
            Check the entries and press <b>Import</b>. See <a href="#course">Your timetable and the course</a>.
          </li>
          <li>
            <b>
              <Link to="/subjects">Progress</Link>:
            </b>{' '}
            mark the subjects you have already finished as <i>Finished</i>. Subjects with lessons in the timetable count as <i>In class</i>{' '}
            by themselves.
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
            Open <Link to="/">Today</Link>. You see a list of question sets in the order to do them. The first open one is marked{' '}
            <b>Up next</b> and already unfolded.
          </li>
          <li>
            Work through each set. Every card says:
            <ul>
              <li>
                the <b>bank</b> (ATPLQ or FreeTAS) and the <b>kind of set</b>: new questions, after the lesson, review, wrong answers,
                mixed, mock exam or last 100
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
            To start a set, tap <b>Open ATPLQ ↗</b> (or FreeTAS) at the top of it: the bank opens in a new tab (start the set’s timer when
            you begin). The chips next to it show the set at a glance (subject, topics, what to pick, how many questions), handy while you
            switch apps. On a laptop with the extension (0.8.0 or newer), <b>Prepare in ATPLQ</b> goes further: ATPLQ comes to the front
            with the New Test form filled in for the set (subject, real exam questions, My progress, only the set’s topics, the number of
            questions, and your countries from Settings). Check it and click <b>Start Test</b> yourself; anything it could not set is named
            in a banner. On the iPad or iPhone the same works in Safari with a bookmark: see <a href="#sync">Laptop, iPad and iPhone</a>.
          </li>
          <li>
            After a set, enter <b>Questions done</b> and <b>Correct %</b>, optionally <b>Minutes</b>, and press <b>Mark as done</b>. The
            next set opens by itself. With the extension, ATPLQ and FreeTAS results also arrive by themselves the next time you open the
            planner.
          </li>
          <li>
            Did something extra? Open <b>Did more than planned?</b> at the bottom of Today so the planner knows.
          </li>
          <li>
            Less time than usual? Under the sets, <b>Different time today?</b> makes today a rest day or gives it 30 min, 1 h or more. The
            sets shrink to fit, and the next days take up the rest. <b>As usual</b> undoes it. The same choice is on every coming day’s
            page.
          </li>
          <li>
            <b>Start timer</b> in a set counts your study time; its minutes go into the result. After 50 minutes of focus it suggests a 10
            min break (change it under Settings › Study time). Breaks do not count as study time. While it runs, a small pill at the bottom
            of every other page shows the time; tap it to go back to the set.
          </li>
          <li>
            Want to remember something about a topic? Open a set and tap <b>Add a note</b>, or tap <b>✎</b> next to a topic on Progress. The
            note shows up whenever that topic is in a set again, and it syncs with your other devices. All your notes, by subject, are under{' '}
            <b>Your notes</b> at the end of Progress: good to read before a test.
          </li>
          <li>
            Hard to get going? Tap <b>Just 15 minutes</b> on Today: it starts the timer on the next set, and after 15 minutes you may stop,
            the day counts. After an empty study day Today says so calmly (never miss twice) and shows your own reason, which you write
            under Settings › Motivation.
          </li>
          <li>
            <b>Momentum</b> on Today shows your rank on the way to the captain’s seat (Cadet, Student pilot, First solo … Captain, by
            questions answered) as a shoulder board with one to four stripes, the route to the next rank, the logbook of the last 4 weeks
            (every day with practice is a waypoint on one line; rest days keep it going, a day without practice breaks it) and your badges.
            A new badge or rank is said once at the top of Today. Switch it all off under Settings › Motivation.
          </li>
        </ol>
        <div className="tip">
          <b>Good to know</b>
          <ul>
            <li>
              The plan follows every change by itself: a result, an exam, a lesson, a setting or an import, also from your other devices.
              Sets you have done today stay as they are; the open ones and the days ahead adjust.
            </li>
            <li>
              Results drive the plan: below 75 % a topic comes back the next day, from 85 % the gaps get longer (1, 3, 7, 14, 30 days).
              Saving results is what makes the plan good.
            </li>
            <li>The minutes you save teach the planner your real speed (Settings → “Use my measured speed”).</li>
          </ul>
        </div>
      </section>

      <section className="card" id="course">
        <h2>3. Your timetable and the course</h2>
        <h3>Import it once</h3>
        <ol className="big">
          <li>
            In FreeTAS, look for the option to subscribe to or export your calendar and copy the link (it often starts with{' '}
            <code>webcal://</code> or <code>https://</code>). Treat it like a password: anyone with it can see your timetable.
          </li>
          <li>
            Open <Link to="/timetable">Timetable</Link>, choose <b>Calendar link</b>, paste it and press <b>Load</b>. If the browser blocks
            the link, install the <a href="#extension">extension</a> and try again, or download the calendar as an <code>.ics</code> file
            and use <b>Calendar file</b>. A PDF of the timetable works too.
          </li>
          <li>
            Check the list: subject, type (lesson, self-study, free day, progress test) and, if you know them, the topics. Untick what
            doesn’t belong. Press <b>Import</b>. Your corrections are remembered for later updates.
          </li>
        </ol>
        <p>
          With a link, the timetable updates by itself each time you open the planner (at most every few hours), so changes from school
          arrive without you doing anything. Progress tests found in the calendar are added under <Link to="/exams">Exams</Link>; check
          their subjects there.
        </p>
        <h3>How the plan follows your lessons</h3>
        <ul>
          <li>
            <b>The calendar only knows the subject</b>, not what a lesson covered, so the planner does not guess topics for questions.
          </li>
          <li>
            <b>ATPLQ is the main bank</b>, for the LBA: new questions, the evening after a lesson and the spaced reviews are all ATPLQ. New
            questions go first where the gap is biggest: topics you have seen least, and among those the ones that count most in the exam
            (“counts a lot in the LBA” on the set).
          </li>
          <li>
            <b>Flags in ATPLQ</b> (My markings), set while you answer: <b>red</b> guessed or not understood, <b>yellow</b> right but unsure
            or slow, <b>green</b> understood but a trap. Reviews end with your red flags, mocks with yellow and green. See{' '}
            <a href="#flags" onClick={(e) => jump(e, 'flags')}>
              How to flag questions
            </a>
            .
          </li>
          <li>
            <b>Want a lesson’s questions that evening?</b> Press <b>Set topics</b> on the lesson on Today (or under Timetable › Edit) and
            tick what it covered, down to subtopics. That evening it gets an ATPLQ set, and a short review the days after. Without topics, a
            subject opens for questions once its block before the progress test is over.
          </li>
          <li>
            <b>FreeTAS after a lesson and before a progress test</b>: set the topics of a lesson and that evening its FreeTAS questions come
            first (at most half the day, the rest the next two days), then ATPLQ on the same topics. Before a progress test the planner
            starts on the test’s own FreeTAS questions (the ones the school’s bank has for that test) as many days ahead as it takes to get
            through them calmly, at least in the prep days you set. Otherwise only ATPLQ.
          </li>
          <li>
            <b>PT6 asks all progress tests.</b> Before it, FreeTAS goes to your wrong answers from all of them first, then their reviews,
            then questions you have not seen, in the share of the day set for FreeTAS. It starts early enough for your wrong answers, at the
            latest in its prep days.
          </li>
          <li>
            <b>After a progress test</b>, enter your results on Exams. The next days bring one ATPLQ set on your lowest subject (its wrong
            answers), until you have practised it once; then the plan goes on as usual.
          </li>
          <li>
            <b>On Sundays</b> the week card on Today adds one or two things for the week ahead: a subject behind for the mock weeks (and how
            much more a day closes it), a subject whose LBA estimate is under the pass mark, or a plan that was mostly not done.
          </li>
          <li>
            <b>Missed a day or two?</b> Nothing piles up: the time left open is spread over the next days, at most a quarter more a day, and
            Today says so (“Catching up”). Switch it off under Setup › Settings › Learn from me.
          </li>
          <li>
            <b>Doing more than planned</b> is fine: every question you answer counts, and the next days adjust. When all sets are done,
            Today shows what comes next.
          </li>
          <li>
            <b>The evening before</b>: <i>Tomorrow in class</i> on the Today page, a 2-minute read with no questions: what each topic of the
            next lessons is about, a few key points, and the subtopics FreeTAS asks most about (from its figures, or your question counts).
            On a Friday it shows Monday’s lessons.
          </li>
          <li>
            <b>Long school days</b> leave less time than short ones: the plan uses the lesson times (6 hours of class or more count as a
            full school day).
          </li>
          <li>
            <b>Before a progress test</b>: in the three weeks before it, its subjects get more and more weight in ATPLQ too; FreeTAS takes
            up to the share set under Settings (60 % by default) of those days.
          </li>
        </ul>
        <h3>Question counts</h3>
        <p>
          How many questions a subject, topic or subtopic has is what you enter under <Link to="/counts">Question counts</Link>, for ATPLQ
          (with your filters) and FreeTAS. Enter the subjects once; topics and subtopics are optional. FreeTAS counts every question it
          keeps: when the extension reads other counts there, the planner offers them in the confirm dialog (and on the Question counts
          page) to take over; counts you typed yourself are left as they are unless you tick them. Empty fields are estimated from the
          syllabus weights and marked as an estimate.
        </p>
        <h3>Reviews (spaced repetition)</h3>
        <p>
          Every topic you practise comes back as a review, at growing gaps: by default after 1, 3, 7, 14 and 30 days. A score at the mark
          (75 %) moves it one step on, 10 points more skip a step. After a weak score it comes back sooner (one step back). Practising a
          topic long before its review is due does not push it away. Before a PT or the LBA the gaps shrink, so every topic of the subject
          comes back in time. <Link to="/subjects">Progress</Link> shows the reviews of the next 7 days.
        </p>
        <p>
          In <Link to="/settings">Settings → Reviews</Link> pick <b>Gentle</b>, <b>Standard</b> or <b>Intense</b>. If you like, also set the
          mark to move on, what happens after a weak score and how much of the day reviews may take. Your own gaps are under Advanced.
        </p>
        <div className="tip">
          <b>Topics</b>
          <p>
            Calendars often only name the subject. The planner then estimates the topic of each lesson from the order of the lessons (shown
            with ≈). Where you know the real topic, set it under Edit on the Timetable page: the plan gets more precise.
          </p>
        </div>
      </section>

      <section className="card" id="flags">
        <h2>4. How to flag questions</h2>
        <p>
          Flag a question in ATPLQ (My markings) <b>right while you answer it</b>, not afterwards. Wrong answers need no flag: ATPLQ
          remembers them, and the planner sends you back through <i>Incorrectly answered</i>. Flags are for what ATPLQ cannot see.
        </p>
        <dl>
          <dt>🔴 Red: guessed or not understood</dt>
          <dd>
            Also when the answer was right by luck. Red flags come back in the next review of the topic, after the wrong answers (“Then · My
            markings: Red Flagged”).
          </dd>
          <dt>🟡 Yellow: right, but unsure or slow</dt>
          <dd>
            Typical for calculations and charts (Mass and Balance, Flight Planning, Performance, General Navigation). Yellow comes back at
            the end of every mock and last-100 set.
          </dd>
          <dt>🟢 Green: understood, but a trap</dt>
          <dd>
            “NOT” or “EXCEPT” in the question, answers that look almost the same, or an official answer you would not expect. Green comes
            back there too, after the yellow ones.
          </dd>
          <dt>📌 Pin: ask in class</dt>
          <dd>For questions to ask your instructor. Once it is clear, take the pin off and give it a colour if it still needs one.</dd>
          <dt>⛔ Do not show: only for broken questions</dt>
          <dd>Only for questions that are outdated or wrong, never for hard ones: you will not see them again, in ATPLQ or in the plan.</dd>
        </dl>
        <h3>Move a flag up as the question gets safe</h3>
        <ul>
          <li>Red, then answered surely: make it yellow.</li>
          <li>Yellow, answered surely and quickly twice: make it green, or take the flag off.</li>
          <li>Green, but wrong again: back to red.</li>
        </ul>
        <div className="tip">
          <b>Rules of thumb</b>
          <ul>
            <li>More than about one in ten questions of a topic flagged? You are flagging too much; keep flags for real gaps.</li>
            <li>Before a progress test or the LBA, do one set of your flagged questions per subject.</li>
            <li>
              Think a question is wrong? Report it in ATPLQ and check <i>Review Questions</i> (i) before you mark it <i>Do not show</i>.
            </li>
          </ul>
        </div>
      </section>

      <section className="card" id="pages">
        <h2>5. What each page does</h2>
        <dl>
          <dt>
            <Link to="/">Today</Link>
          </dt>
          <dd>
            Today’s sets with click instructions, your lessons today, saving results, extra questions. Tap the exam or phase tile for Exams
            or the Calendar.
          </dd>
          <dt>
            <Link to="/calendar">Calendar</Link>
          </dt>
          <dd>
            The coming 2, 4 or 8 weeks: exams, lessons, phase and load per day. Click a day to see its plan; there, swipe sideways for the
            next or previous day. Under each week: its planned and done questions. Days of this week already behind you show what you did
            and your score; open one to see its results next to what was planned. With <b>Plan rest days</b> you tap days off; the planner
            moves their work to other days.
          </dd>
          <dt>
            <Link to="/subjects">Progress</Link>
          </dt>
          <dd>
            Coverage and score per subject and topic, and whether a subject is exam-ready (85&nbsp;% and up). Tap a topic under{' '}
            <b>Needs work</b> or <b>Coming reviews</b> to open it in the subject table, or a day of the coming reviews to see only its
            topics.
          </dd>
          <dt>
            <Link to="/history">History</Link>
          </dt>
          <dd>
            Every result by day: time, bank, subject and topic, kind of set, number of questions and score. Filter by subject, bank and
            period. From 15 December to 6 January a card looks back on your year.
          </dd>
          <dt>
            <Link to="/exams">Exams</Link>
          </dt>
          <dd>
            Progress tests and LBA exam days. Before a progress test the plan works through its FreeTAS questions; before the LBA come mock
            exams and the last 100.
          </dd>
          <dt>
            <Link to="/timetable">Timetable</Link>
          </dt>
          <dd>Import and check your timetable; lessons, self-study, free days and holidays, with times and topics.</dd>
          <dt>
            <Link to="/settings">Settings</Link>
          </dt>
          <dd>Dates, study time, speed, ATPLQ filters, extension status, sync and backup.</dd>
        </dl>
        <p className="sm mut">
          The tabs are for every day: Today, Calendar, Progress and History. Everything you set once (timetable, exams, question counts,
          settings) and this guide are under Setup.
        </p>
      </section>

      <section className="card" id="extension">
        <h2>6. Browser extension</h2>
        <p>
          The extension reads your progress in ATPLQ and FreeTAS while you are logged in there, and hands it to the planner the next time
          you open it in the same browser. You don’t type anything in. Your passwords never leave your browser, and the extension sends data
          nowhere except to this planner page.
        </p>
        <p>
          It works in <b>Chrome, Edge and Firefox on a computer</b>. Browsers on iPad and iPhone can’t run it; there you enter results with{' '}
          <Link to="/add">Add a result</Link> and use <a href="#sync">sync</a> to see what the laptop read.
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
          <li>
            Log in to ATPLQ (<code>app.atplquestions.com</code>) and FreeTAS (<code>freetas.ai.studio</code>) as usual.
          </li>
          <li>
            Use them as you always do. There is no special page to open: the extension reads whatever the sites load and show, also when you
            switch subjects or answer questions.
          </li>
          <li>Click the extension icon. Green means figures were read; orange means the site was opened but nothing was recognised yet.</li>
          <li>
            Open the planner in the same browser. When something new was answered, a line at the top asks whether to add it. <b>Review</b>{' '}
            shows each topic with the number of new answers, your score and the set of today it counts as; tick what you want and press{' '}
            <b>Add</b>. Added sets are ticked off on Today, and everything appears on the <Link to="/history">History</Link> page with time
            and score. In <Link to="/settings">Settings → Browser extension</Link> you choose how results get in: after you confirm them,
            straight away, or only what you enter yourself (with <Link to="/add">Add a result</Link> on Today and History).
          </li>
        </ol>
        <div className="tip">
          <b>If nothing is recognised</b>
          <p>
            The extension knows topics by their syllabus code (<code>050-09-01</code>) or their exact name (<i>Icing</i>) next to your
            counts. If a site shows them differently, open <i>Outline for the developer</i> in the extension’s window: it lists the
            structure of what the site loaded, without your figures. Look it over, remove anything personal and send it to whoever maintains
            the planner, so the reader can learn the layout. Until then, save your results with <i>Add a result</i>.
          </p>
        </div>

        <h3>Update the extension</h3>
        <p>
          Download the zip again, replace the contents of your folder with it, then press the reload arrow on the extension’s card in{' '}
          <code>chrome://extensions</code>. The planner tells you when a newer extension is ready (a yellow line at the top, and in the
          extension’s window); the bottom of every page shows which versions you are using.
        </p>
        <p>
          While ATPLQ or FreeTAS is open, also in a tab in the background, the extension keeps reading: it looks at the page every minute
          and loads your statistics again every 5 minutes (only addresses the site itself used, with your existing login). You can switch
          that off in the extension’s window. The planner itself updates on its own when you open it.
        </p>
        <p>
          FreeTAS keeps your finished quizzes in the browser. The extension reads them from there too, whatever page is open, so each quiz
          is added on the day and at the time you took it, with its own score, and a progress-test simulation counts as a mock exam. A quiz
          you took on another device is offered once it reaches this browser. Quizzes you leave out are not offered again.
        </p>
      </section>

      <section className="card" id="sync">
        <h2>7. Laptop, iPad and iPhone</h2>
        {accountsAvailable() ? (
          <p>
            Your data lives in the browser you use. To see the same plan on several devices, <b>sign in</b> under{' '}
            <Link to="/settings">Setup › Your account</Link> on each of them, with the same email: by email link, password or Google. The
            first time, what that browser holds goes into your account. In the planner installed on the home screen of an iPad or iPhone,
            sign in with a password or Google, because a link from an email opens in Safari instead. (Sync through a private GitHub gist is
            still there for those who used it before.)
          </p>
        ) : (
          <p>
            Your data lives in the browser you use. To see the same plan on several devices, the planner keeps a copy in a{' '}
            <b>private gist</b> (a small private file) in your GitHub account. You need a free GitHub account for this.
          </p>
        )}
        <h3>Put the planner on your home screen</h3>
        <p>
          On the iPad or iPhone, open the planner in Safari, tap <b>Share</b> and then <b>Add to Home Screen</b>. It then opens like an app,
          full screen, with its own icon, and updates itself. On Android and in Chrome on a computer, use <b>Install app</b> in the
          browser’s menu.
        </p>
        <h3>Prepare a set in Safari</h3>
        <p>
          Extensions don’t run on the iPad or iPhone, but a bookmark can do the same job in Safari (not in the ATPLQ app). Set it up once
          under <Link to="/settings">Settings → iPad &amp; iPhone</Link>. Then <b>Prepare in ATPLQ</b> on a set copies it and opens ATPLQ;
          tap the <b>ATPL Prepare</b> bookmark on any ATPLQ page and allow <b>Paste</b>. It opens New Test and fills it in as on the laptop,
          and you still click <b>Start Test</b> yourself. Planner opened from the Home Screen? Then Prepare only copies the set: links from
          there open in a small window without bookmarks, so switch to ATPLQ in Safari yourself.
        </p>
        <h3>Without a network</h3>
        <p>
          Once you have opened the planner on a device, it also opens and works there without a network, on a plane or with poor school
          Wi-Fi. A small <b>Offline</b> sign shows in the bar. Everything you save stays on the device; sync with your other devices catches
          up as soon as you are online again.
        </p>
        <h3>Enter results on the iPad or iPhone</h3>
        <p>
          Tap <Link to="/add">Add a result</Link> on Today or History, or <i>Enter full result</i> on a planned set. Pick the bank, the kind
          of set, the subject and the topics you practised, then type what the bank shows at the end: the number of questions, the correct
          answers (or the score in %), the questions left unanswered and the minutes. The score, wrong answers, the 75 % pass mark and the
          seconds per question appear while you type. For a test over several topics you can enter the score per topic, so weak topics show
          up on Progress. Tap ✎ on History to correct a result.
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
            Do the same on your iPad and iPhone (Safari). On a Mac and iPhone with the same Apple ID, <b>Copy token for another device</b>{' '}
            on the laptop and paste it on the iPhone (Universal Clipboard).
          </li>
        </ol>
        <p>
          That is all. Everything else comes over by itself: dates, exams, timetable, calendar link, results, today’s plan and every
          setting, including the review settings. Sync runs when you open the planner, a few seconds after each change, when you are back
          online and every 5 minutes. The cloud at the top shows its state; tap it to sync at once. If two devices change the same setting,
          the later change wins; results from all devices are kept.
        </p>
        <p className="mut sm">
          Keep the token to yourself: don’t send it in chats or emails. It stays in the browser where you entered it and is never part of a
          backup. If it leaks, delete it on GitHub and create a new one.
        </p>
        <h3>Reminders</h3>
        <p>
          The planner can send a notification when today’s sets are still open, at the hours you pick: “2 of 4 sets still open today” with
          what is left. Nothing comes on rest days or once everything is done. It reads your plan from sync, so it needs sync on every
          device you study on.
        </p>
        <ol className="big">
          <li>
            On the iPhone and iPad, put the planner on the Home Screen first (above) and open it from there: iOS only lets Home Screen apps
            show notifications.
          </li>
          <li>
            Open <Link to="/settings">Settings → Reminders</Link>, pick the hours and press <b>Turn on reminders here</b>. Allow
            notifications when asked. Do this on each device that should remind you.
          </li>
          <li>
            Once: open <b>One-time setup on GitHub</b> on that card and follow the three steps. A job on GitHub then checks your plan every
            hour and sends the reminders; it may come up to half an hour late.
          </li>
        </ol>
      </section>

      <section className="card" id="backup">
        <h2>8. Backup</h2>
        <p>
          Clearing the browser’s website data deletes the planner’s data on that device. Now and then, open{' '}
          <Link to="/settings">Settings → Backup</Link>, press <b>Show backup</b>, and save the text in a file. To bring it back, paste the
          text into the box and press <b>Restore from text below</b>. With sync switched on, the gist is a second copy.
        </p>
      </section>

      <section className="card" id="share">
        <h2>9. Share with friends</h2>
        <p>
          The planner is free, and anyone can use it with the link: <ShareLink />
        </p>
        <ul>
          <li>
            <b>Everyone has their own data.</b>{' '}
            {accountsAvailable()
              ? 'Each friend signs in with their own account (Setup › Your account: email link, password or Google), and their plan, results, exams and settings are then the same on all their devices. Nobody sees anyone else’s data, also not the person who shared the link. Without signing in, the planner keeps everything in that one browser.'
              : 'Plans, results, exams and settings stay in the browser of the person who uses the planner. Nothing goes to a server except their own gist when they turn on sync, and nobody sees anyone else’s data, also not the person who shared the link.'}
          </li>
          <li>
            <b>Each friend starts with</b> section 1 above: their dates, study time and exams. The extension is the same download (section
            6); each one installs it in their own browser.
          </li>
          {!accountsAvailable() && (
            <li>
              <b>Sync between their own devices</b> works with their own GitHub account and token (section 7), into a gist of their own.
            </li>
          )}
          <li>
            <b>FreeTAS is the school’s own bank:</b> its question counts per progress test are built in from the school’s exports, so they
            fit everyone in the same course. Friends who only use ATPLQ simply leave FreeTAS out.
          </li>
          <li>
            <b>Reminders</b> come from a job on GitHub that only the owner of the planner’s repository can set up, so they are not there for
            friends.
          </li>
        </ul>
      </section>

      <section className="card" id="help">
        <h2>10. Questions and problems</h2>
        <dl>
          <dt>Today shows nothing to do.</dt>
          <dd>
            Check that you added at least one LBA exam day, that your planning start date has passed, and that the subjects are not all
            marked <i>To come</i> on the Progress page. Rest days and exam days are free on purpose.
          </dd>
          <dt>The plan is too much or too little.</dt>
          <dd>Change the study time per day type in Settings: today’s open sets and the days ahead follow at once.</dd>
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
          <dd>
            Look at the cloud at the top on both devices: it should say “Synced” (tap it to sync at once). A red cloud means the token was
            refused: connect again in Settings with a valid token. The device where you studied syncs a few seconds after each change, as
            long as it is online.
          </dd>
        </dl>
      </section>
    </main>
  );
}

/** The planner's address, to share: the phone's share sheet where there is one, else copied. */
function ShareLink() {
  const url = `${location.origin}${import.meta.env.BASE_URL}`;
  const [note, setNote] = useState('');
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'ATPL Planner', text: 'A free day-by-day planner for ATPL theory.', url });
      else {
        await navigator.clipboard.writeText(url);
        setNote('Link copied.');
      }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setNote('Could not share here: copy the link instead.');
    }
  };
  return (
    <>
      <a href={url}>{url}</a>{' '}
      <button type="button" className="sm" onClick={() => void share()}>
        Share link
      </button>
      {note && (
        <span className="sm mut" role="status">
          {' '}
          {note}
        </span>
      )}
    </>
  );
}

/** HashRouter owns the URL hash, so scroll to a section by hand. */
function jump(e: React.MouseEvent, id: string) {
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
