import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import Hero from '../components/Hero';
import SetCard from '../components/SetCard';
import { BOOKMARK_CATEGORIES } from '../../engine/bookmarks';
import { usePartFromLink } from '../hooks';
import { goToPart } from '../scroll';

/** Built by the deploy workflow next to the site (see .github/workflows/deploy.yml). */
const EXTENSION_ZIP = `${import.meta.env.BASE_URL}atpl-planner-extension.zip`;

export default function Guide() {
  usePartFromLink();
  return (
    <main className="guide">
      <Hero page="/guide">
        <h1>Guide</h1>
        <p className="lede">How the planner decides, and how you use it.</p>
      </Hero>

      <div className="set-folds">
        <div className="set-body">
          <SetCard id="start" title="1. Set up in 10 minutes">
            <p>Do this once on the device you use most (normally your laptop).</p>
            <ol className="big">
              <li>
                <b>
                  <Link to="/settings#set-dates">Settings</Link> → You and your dates:
                </b>{' '}
                your name, the day you start planning and the last day of the course.
              </li>
              <li>
                <b>
                  <Link to="/settings#set-time">Settings</Link> → Study time:
                </b>{' '}
                how long you can study on a school day, a day off and a full study day. Be honest; the plan fills exactly this time.
              </li>
              <li>
                <b>
                  <Link to="/settings#set-atplq">Settings</Link> → ATPLQ:
                </b>{' '}
                the country and question filter you use in ATPLQ (for example <i>Germany (LBA)</i> and <i>Only real exam questions</i>). The
                click instructions use them.
              </li>
              <li>
                <b>
                  <Link to="/exams">Exams</Link>:
                </b>{' '}
                add every progress test with <b>+ Progress test</b> and the LBA with its first and last day. LBA exams on dates weeks apart,
                or a resit, are one <b>LBA sitting</b> each: in between, the plan works only on the subjects still to come. For a progress
                test, say how many prep days you get and whether there is school during them.
              </li>
              <li>
                <b>
                  <Link to="/timetable">Timetable</Link>:
                </b>{' '}
                import your timetable: paste the calendar link from FreeTAS (best, it stays up to date), or upload a calendar file or a PDF.
                Check the entries and press <b>Import</b>. See <Link to="/guide#course">Your timetable and the course</Link>.
              </li>
              <li>
                <b>
                  <Link to="/subjects">Progress</Link>:
                </b>{' '}
                tap a subject (or choose <b>Table</b>) and mark those you have already finished as <i>Finished</i>. Subjects with lessons in
                the timetable count as <i>In class</i> by themselves.
              </li>
              <li>
                Optional but recommended: install the <Link to="/guide#extension">browser extension</Link> and set up{' '}
                <Link to="/guide#sync">sync with your iPad</Link>.
              </li>
            </ol>
            <p className="mut sm">
              The checklist on <Link to="/">Today</Link> shows which of these steps are still open.
            </p>
          </SetCard>

          <SetCard id="daily" title="2. Your daily routine">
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
                    <b>numbered steps</b>: exactly what to click, e.g. <i>Open ATPLQ › MET</i>, <i>Topic 050-09</i>,{' '}
                    <i>My progress: Unseen</i>
                  </li>
                  <li>
                    <b>Why today</b>: the reason the planner chose it
                  </li>
                </ul>
              </li>
              <li>
                To start a set, tap <b>Open ATPLQ ↗</b> (or FreeTAS) at the top of it: the bank opens in a new tab (start the set’s timer
                when you begin). On a laptop with the extension (0.8.0 or newer), <b>Prepare in ATPLQ</b> goes further: ATPLQ comes to the
                front with the New Test form filled in for the set (subject, real exam questions, My progress, only the set’s topics, the
                number of questions, and your countries from Settings). Check it and click <b>Start Test</b> yourself; anything it could not
                set is named in a banner. On the iPad or iPhone the same works in Safari: see{' '}
                <Link to="/guide#sync">Laptop, iPad and iPhone</Link>.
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
                Less time than usual? Under the sets, <b>Other time today</b> makes today a rest day or gives it 30 min, 1 h or more. The
                sets shrink to fit, and the next days take up the rest. <b>As usual</b> undoes it. The same choice is on every coming day’s
                page. In the evening, when more is open than fits, one line offers to plan just what still does; when your day ends it
                learns from your results.
              </li>
              <li>
                Want a day for one subject? <b>Focus day</b> (also on every coming day’s page) is optional: pick the subject and{' '}
                <b>Mostly</b> (about 70 % of the day, the rest keeps the other subjects going) or <b>All day</b> (only that subject; other
                reviews move to the next days). It also works for a subject not taught yet. <b>Off</b> undoes it. The calendar marks focus
                days.
              </li>
              <li>
                <b>Start timer</b> in a set counts your study time; its minutes go into the result. After 50 minutes of focus it suggests a
                10 min break (change it under Settings › Study time). Breaks do not count as study time. While it runs, a small pill at the
                bottom of every other page shows the time; tap it to go back to the set.
              </li>
              <li>
                Want to remember something about a topic? Open a set and tap <b>Add a note</b>, or tap the pencil next to a topic on
                Progress. The note shows up whenever that topic is in a set again, and it syncs with your other devices. All your notes, by
                subject, are under <b>Your notes</b> at the end of Progress: good to read before a test.
              </li>
              <li>
                Hard to get going? Tap <b>Just 15 minutes</b> on Today: it starts the timer on the next set, and after 15 minutes you may
                stop, the day counts. After an empty study day Today says so calmly (never miss twice) and shows your own reason, which you
                write under Settings › Motivation.
              </li>
              <li>
                <b>Keeping going</b> is one card beside the sets (below them on a phone), with three simple rules. A <b>study day</b> with a
                set done makes your run longer, and with every set done it is golden. Seven days in a row or the week’s mission bring a
                joker (two at most): it makes up for a missed day by itself; rest days never count against you. Every <b>set</b> brings
                today’s flight further, and the next day starts where you landed. Every <b>question</b> counts towards your next rank, and
                higher ranks fly larger aircraft farther: a cadet starts in a small Cirrus. Each Monday brings one mission that fits where
                you stand.
              </li>
              <li>
                The <b>Logbook</b> has the rest: all your flights on a globe (its corner arrows fill the screen, with your aircraft and
                passport), your licence with a stamp for each subject passed in a progress test, exam-ready or passed in the LBA, and your
                badges. Switch it all off under Settings › Motivation.
              </li>
            </ol>
            <div className="tip">
              <b>Good to know</b>
              <ul>
                <li>
                  The plan follows every change by itself: a result, an exam, a lesson, a setting or an import, also from your other
                  devices. Sets you have done today stay as they are; the open ones and the days ahead adjust.
                </li>
                <li>
                  Results drive the plan: below 75 % a topic comes back the next day, from 85 % the gaps get longer (1, 3, 7, 14, 30 days).
                  Saving results is what makes the plan good.
                </li>
                <li>
                  <b>How long a set takes</b> comes from your own times: your pace in the subject, made finer by the topic, the subtopic and
                  whether the questions are new or wrong answers. The more timed questions a topic has, the more its own pace counts; newer
                  sets count more. The number of questions follows from that time. The extension reads the times by itself; for results you
                  type, add the minutes. Progress → Your pace shows what it found, and Settings → My pace switches it off.
                </li>
              </ul>
            </div>
          </SetCard>

          <SetCard id="course" title="3. Your timetable and the course">
            <h3>Import it once</h3>
            <ol className="big">
              <li>
                In FreeTAS, look for the option to subscribe to or export your calendar and copy the link (it often starts with{' '}
                <code>webcal://</code> or <code>https://</code>). Treat it like a password: anyone with it can see your timetable.
              </li>
              <li>
                Open <Link to="/timetable">Timetable</Link>, choose <b>Calendar link</b>, paste it and press <b>Load</b>. If the browser
                blocks the link, install the <Link to="/guide#extension">extension</Link> and try again, or download the calendar as an{' '}
                <code>.ics</code> file and use <b>Calendar file</b>. A PDF of the timetable works too.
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
                In a subject you have in class, new questions come on the topics you set for its lessons and on those you already practise.
              </li>
              <li>
                <b>ATPLQ is the main bank</b>, for the LBA: new questions, the evening after a lesson and the spaced reviews are all ATPLQ.
                New questions go first where the gap is biggest: topics you have seen least, and among those the ones that count most in the
                exam (“counts a lot in the LBA” on the set).
              </li>
              <li>
                <b>Bookmarks in ATPLQ</b>, set while you answer, keep what the score does not show: your guesses. The steps of a set say
                when to open them again. See{' '}
                <a href="#bookmarks" onClick={(e) => jump(e, 'bookmarks')}>
                  Bookmarks in ATPLQ
                </a>
                .
              </li>
              <li>
                <b>Want a lesson’s questions that evening?</b> Press <b>Set topics</b> on the lesson on Today (or under Timetable › Edit)
                and tick what it covered, down to subtopics. That evening it gets an ATPLQ set, and a short review the days after.{' '}
              </li>
              <li>
                <b>Only what you have had.</b> In a subject you have in class, questions and reviews come only on topics of your lessons,
                topics you chose for a test of your own and those you tick as had. A set of the planner’s or a broad test does not count:
                then Today asks you once. Set topics or single subtopics on a lesson in the Timetable, or open the subject on Progress and
                tick them there; untick what you have not had yet. All opens once you set the subject to <b>Finished</b> or the course’s
                lessons are over. In the prep days of a progress test, FreeTAS also brings topics nobody ticked or unticked.
              </li>
              <li>
                <b>FreeTAS after a lesson and before a progress test</b>: set the topics of a lesson and that evening its FreeTAS questions
                come first (at most half the day, the rest the next two days), then ATPLQ on the same topics. Before a progress test the
                planner starts on the test’s own FreeTAS questions (the ones the school’s bank has for that test) as many days ahead as it
                takes to get through them calmly, at least in the prep days you set. Otherwise only ATPLQ.
              </li>
              <li>
                <b>PT6 asks all progress tests.</b> Before it, FreeTAS goes to your wrong answers from all of them first, then their
                reviews, then questions you have not seen, in the share of the day set for FreeTAS. It starts early enough for your wrong
                answers, at the latest in its prep days. The last day before a test brings only its subjects and four hours at most, unless
                you set another time.
              </li>
              <li>
                <b>After a progress test</b>, enter your results on Exams. The next days bring one ATPLQ set on your lowest subject (its
                wrong answers), until you have practised it once; then the plan goes on as usual.
              </li>
              <li>
                <b>What the week changed</b> stands in the week card on Today on Sundays and Mondays: the subjects that moved most, and what
                the next week holds.
              </li>
              <li>
                <b>How it’s going</b>, in the week card on Today, is new every Sunday and Wednesday: what is solid, what needs work and how
                much you do. Signed in, you can let the assistant write it; it then gets only these figures, never your name.
              </li>
              <li>
                <b>How long you stay sharp.</b> When your results show on several days that your score falls after so many hours of study,
                longer days start with new and hard topics. Progress › Your pace says so.
              </li>
              <li>
                <b>Missed a day or two?</b> Nothing piles up: the time left open is spread over the next days, at most a quarter more a day,
                and Today says so (“Catching up”). Switch it off under Setup › Settings › Learn from me. A single set you did not get to
                comes back through its topics in a later set; once you have practised them, “Sets done” counts it too.
              </li>
              <li>
                <b>After an exam</b>, Today asks for your scores (or enter them under <Link to="/exams">Exams</Link>). A weak subject then
                gets more room in the plan. From three subject scores on, the planner also compares them with your practice in the four
                weeks before: if exams go less well than practice, the LBA estimate counts your practice lower, by 10 % at most.
              </li>
              <li>
                <b>The day before an exam</b>, Today links to your sheet: your notes and the topics with the most wrong answers still open,
                on one page to read that evening. Write notes under a topic on Progress, or right on the sheet.
              </li>
              <li>
                <b>If the LBA were today</b>, at the top of <Link to="/subjects">Progress</Link>, says how many subjects you would likely
                pass and which topic helps most now.
              </li>
              <li>
                <b>Doing more than planned</b> is fine: every question you answer counts, and the next days adjust. When all sets are done,
                Today shows what comes next.
              </li>
              <li>
                <b>The evening before</b>: <i>Tomorrow in class</i> on the Today page, a 2-minute read with no questions: what each topic of
                the next lessons is about, a few key points, and the subtopics FreeTAS asks most about (from its figures, or your question
                counts). On a Friday it shows Monday’s lessons.
              </li>
              <li>
                <b>Long school days</b> leave less time than short ones: the plan uses the lesson times (6 hours of class or more count as a
                full school day).
              </li>
              <li>
                <b>Before a progress test</b>: in the three weeks before it, its subjects get more and more weight in ATPLQ too; FreeTAS
                takes up to the share set under Settings (60 % by default) of those days.
              </li>
            </ul>
            <h3>Question counts</h3>
            <p>
              How many questions a subject, topic or subtopic has is what you enter under <Link to="/counts">Question counts</Link>, for
              ATPLQ (with your filters) and FreeTAS. Enter the subjects once; topics and subtopics are optional. FreeTAS counts every
              question it keeps: when the extension reads other counts there, the planner offers them in the confirm dialog (and on the
              Question counts page) to take over; counts you typed yourself are left as they are unless you tick them. Empty fields are
              estimated from the syllabus weights and marked as an estimate.
            </p>
            <h3>Reviews (spaced repetition)</h3>
            <p>
              Every topic you practise comes back as a review, at growing gaps: by default after 1, 3, 7, 14 and 30 days. A score at the
              mark (75 %) moves it one step on, 10 points more skip a step. After a weak score it comes back sooner (one step back).
              Practising a topic long before its review is due does not push it away. Before a PT or the LBA the gaps shrink, so every topic
              of the subject comes back in time. The gaps also follow you: a topic you still know well comes back later, one you forget
              quickly sooner (Progress › Your pace shows which). <Link to="/subjects">Progress</Link> shows the reviews of the next 7 days.
              New questions of a topic start with the subtopic you score worst in, then go on in the order of the syllabus.
            </p>
            <p>
              In <Link to="/settings#set-reviews">Settings → Reviews</Link> pick <b>Gentle</b>, <b>Standard</b> or <b>Intense</b>. If you
              like, also set the mark to move on, what happens after a weak score and how much of the day reviews may take. Your own gaps
              are under Advanced.
            </p>
            <div className="tip">
              <b>Topics</b>
              <p>
                Calendars often only name the subject. The planner then estimates the topic of each lesson from the order of the lessons
                (shown with ≈). Where you know the real topic, set it under Edit on the Timetable page: the plan gets more precise.
              </p>
            </div>
          </SetCard>

          <SetCard id="bookmarks" title="4. Bookmarks in ATPLQ">
            <p>
              You mark only one thing yourself: a question you <b>guessed</b>. Everything else happens by itself.
            </p>
            <h3>What you do</h3>
            <dl className="flag-do">
              <dt>Right, and you knew it</dt>
              <dd>Nothing.</dd>
              <dt>Wrong</dt>
              <dd>Nothing. Read the explanation; ATPLQ remembers it.</dd>
              <dt>Right, but guessed or unsure</dt>
              <dd>
                Tap the bookmark and choose <b>Review later</b>, best before you answer: ATPLQ goes on at once when you are right.
              </dd>
            </dl>
            <h3>What happens by itself</h3>
            <ol className="flag-way" aria-label="The way of a wrong question">
              <li>
                <b>Wrong</b> waits for the next review
              </li>
              <li>
                <b>Right once</b> goes into Review later
              </li>
              <li>
                <b>Right on a second day</b> is safe and leaves it when you next see it
              </li>
            </ol>
            <ul>
              <li>
                <b>A test with Incorrectly answered?</b> Every question you get right there goes into Review later, unless it is safe
                already. If the extension did not see how the test started, it asks once: tap <b>Yes</b>. The bookmark is there before you
                answer and goes again if you are wrong.
              </li>
              <li>
                <b>Guesses</b> leave Review later once you get them right on another day.
              </li>
              <li>
                <b>Wrong three times?</b> The question goes into Last look and is safe only after three days right. When several in one
                subtopic do this, your next set there says what to read first.
              </li>
              <li>
                <b>A calculation or chart you got wrong</b> also goes into Calculation or Chart, if you switch that on. The extension goes
                by given values and the words of the question, and leaves out what is not clear.
              </li>
              <li>
                <b>Many right only once?</b> The topic comes back earlier.
              </li>
              <li>
                <b>In an exam</b> answers are only counted. Nothing is said or marked.
              </li>
            </ul>
            <h3>When you see them again</h3>
            <dl>
              <dt>Every review</dt>
              <dd>
                Each set gets only the tests it needs that day. <b>Bookmarks</b> come when at least five questions in a topic are due again:
                three days after you got them right once, all of them in the ten days before an exam. <b>Wrong answers</b> come from three
                on.
                <b> New questions</b> fill up the rest. <b>Why today</b> on the set says what was found.
              </dd>
              <dt>Guesses you saved yourself</dt>
              <dd>
                These are not counted. Tap <b>Bookmarks here too?</b> on a set when you want them.
              </dd>
              <dt>The evening before an exam</dt>
              <dd>
                You read <b>Last look</b>, nothing else.
              </dd>
            </dl>
            <h3>Set up once</h3>
            <ol>
              <li>
                In ATPLQ, create a bookmark category called <b>Last look</b>. Review later is there already.
              </li>
              <li>
                Tick <b>Set Review later and Last look for me</b> under <Link to="/settings#set-bookmarks">Settings → Bookmarks</Link>. It
                needs the extension, or on iPad and iPhone the Safari script.
              </li>
              <li>
                If you like: create <b>Calculation</b> and <b>Chart</b> in ATPLQ and tick <b>Sort wrong answers</b> in the same place.
              </li>
            </ol>
            <details className="set-fine">
              <summary>Extra categories, if you like</summary>
              <p>
                Skip these at first. If one helps you, create it in ATPLQ under the name in{' '}
                <Link to="/settings#set-bookmarks">Settings → Bookmarks</Link>. Your sets name only those that fit the subject. You set and
                remove them yourself, except Calculation and Chart when those are sorted for you.
              </p>
              <dl>
                {BOOKMARK_CATEGORIES.filter((c) => c.extra).map((c) => (
                  <Fragment key={c.id}>
                    <dt>{c.name}</dt>
                    <dd>
                      {c.set} <b>Again:</b> {c.again.charAt(0).toLowerCase() + c.again.slice(1)}.
                    </dd>
                  </Fragment>
                ))}
              </dl>
            </details>
            <details className="set-fine">
              <summary>Without the extension or script</summary>
              <p>Then you do three things yourself:</p>
              <ul>
                <li>
                  A wrong question right again, but you were not sure: save it in Review later. It leaves Incorrectly answered at once.
                </li>
                <li>Right again from Review later on another day: take it off.</li>
                <li>Wrong for the third time, or still open after a mock: save it in Last look.</li>
              </ul>
            </details>
          </SetCard>

          <SetCard id="pages" title="5. What each page does">
            <dl>
              <dt>
                <Link to="/">Today</Link>
              </dt>
              <dd>
                Today’s sets with click instructions, your lessons today, saving results, extra questions. Tap the exam or phase tile for
                Exams or the Calendar.
              </dd>
              <dt>
                <Link to="/calendar">Calendar</Link>
              </dt>
              <dd>
                The plan for 2, 4 or 8 weeks: exams, lessons and load per day, with a sum under each week. Swipe sideways, or press the
                arrow keys or buttons, for later weeks and for the ones behind you: those show what you did and your score. Tap a day for
                its plan and results; there the same moves go from day to day. With <b>Plan rest days</b> you tap days off; the planner
                moves their work to other days.
              </dd>
              <dt>
                <Link to="/subjects">Progress</Link>
              </dt>
              <dd>
                Three parts. <b>Subjects</b>: how the LBA would go today, then a tile for each subject: the ring shows how many of its
                questions you have seen, the columns your score in each topic. The score of a subject is what an exam would show today:
                every topic by its share of the questions, and half of it your last two mocks once you have some. Tap a tile for its topics,
                FreeTAS score and mocks, or choose <b>Table</b> for all subjects in a list. A subject is exam-ready at 85&nbsp;% and up. Tap
                a topic under <b>Needs work</b> or <b>Coming reviews</b> to open it in its subject, or a day of the coming reviews to see
                only its topics; both are under <b>To work on</b>. <b>Your pace</b>: whether you see every question before the mock weeks,
                your time for one question next to what the exam gives you, and your last weeks.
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
                Progress tests and LBA exam days, with your score and the questions seen per subject; tap one to open it on Progress. Until
                FreeTAS for a test starts, that is ATPLQ on the topics you have had. Before a progress test the plan works through its
                FreeTAS questions; before the LBA come mock exams and, in the last days, one final check per subject (up to the last 100
                real questions). After a mock, Today says whether it was a pass and which topics cost the most. Between the last lesson and
                the mocks, each day has one short set at <b>Exam pace</b>: 20 questions in the time the exam gives, in a subject where you
                still take longer.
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
          </SetCard>

          <SetCard id="extension" title="6. Browser extension">
            <p>
              The extension reads your progress in ATPLQ and FreeTAS while you are logged in there, and hands it to the planner the next
              time you open it in the same browser. You don’t type anything in. Your passwords never leave your browser, and the extension
              sends data nowhere except to your planner: on this page, or, with <b>Second screen</b> switched on, to your planner on another
              device by way of the planner’s own service.
            </p>
            <p>
              It works in <b>Chrome, Edge and Firefox on a computer</b>. Browsers on iPad and iPhone can’t run it; there you enter results
              with <Link to="/add">Add a result</Link> and use <Link to="/guide#sync">sync</Link> to see what the laptop read.
            </p>
            <p>
              <a className="btn pri" href={EXTENSION_ZIP} download>
                Download the extension (.zip)
              </a>
            </p>

            <h3>Install in Chrome or Edge</h3>
            <ol className="big">
              <li>
                Download the zip above and <b>unzip</b> it into a folder you keep, for example <code>Documents/atpl-planner-extension</code>
                . Don’t delete the folder afterwards; the browser loads the extension from it.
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
              Chrome may show a note about developer-mode extensions when it starts. That is normal for extensions not installed from the
              store; close it.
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
                Use them as you always do. There is no special page to open: the extension reads whatever the sites load and show, also when
                you switch subjects or answer questions.
              </li>
              <li>
                Click the extension icon. Green means figures were read; orange means the site was opened but nothing was recognised yet.
              </li>
              <li>
                Open the planner in the same browser. When something new was answered, a line at the top asks whether to add it.{' '}
                <b>Review</b> shows each topic with the number of new answers, your score and the set of today it counts as; tick what you
                want and press <b>Add</b>. Added sets are ticked off on Today, and everything appears on the{' '}
                <Link to="/history">History</Link> page with time and score. In{' '}
                <Link to="/settings#set-ext">Settings → Browser extension</Link> you choose how results get in: after you confirm them,
                straight away, or only what you enter yourself (with <Link to="/add">Add a result</Link> on Today and History).
              </li>
            </ol>
            <div className="tip">
              <b>If nothing is recognised</b>
              <p>
                The extension knows topics by their syllabus code (<code>050-09-01</code>) or their exact name (<i>Icing</i>) next to your
                counts. If a site shows them differently, open <i>Outline for the developer</i> in the extension’s window: it lists the
                structure of what the site loaded, without your figures. Look it over, remove anything personal and send it to whoever
                maintains the planner, so the reader can learn the layout. Until then, save your results with <i>Add a result</i>.
              </p>
            </div>

            <h3>Update the extension</h3>
            <p>
              Download the zip again, replace the contents of your folder with it, then press the reload arrow on the extension’s card in{' '}
              <code>chrome://extensions</code>. The planner tells you when a newer extension is ready (a yellow line at the top, and in the
              extension’s window); the bottom of every page shows which versions you are using.
            </p>
            <p>
              While ATPLQ or FreeTAS is open, also in a tab in the background, the extension keeps reading: it looks at the page every
              minute and loads your statistics again every 5 minutes (only addresses the site itself used, with your existing login). You
              can switch that off in the extension’s window. The planner itself updates on its own when you open it.
            </p>
            <p>
              FreeTAS keeps your finished quizzes in the browser. The extension reads them from there too, whatever page is open, so each
              quiz is added on the day and at the time you took it, with its own score, and a progress-test simulation counts as a mock
              exam. A quiz you took on another device is offered once it reaches this browser. Quizzes you leave out are not offered again.
            </p>
          </SetCard>

          <SetCard id="sync" title="7. Laptop, iPad and iPhone">
            <p>
              Your data lives in the browser you use. To see the same plan on several devices, <b>sign in</b> on each of them with the same
              account: the window that greets you, the round button at the top, or{' '}
              <Link to="/settings#set-account">Setup › Your account</Link>. Use an email link, a password or Google. The first time, what
              that browser holds goes into your account. In the planner installed on the home screen of an iPad or iPhone, sign in with a
              password or Google, because a link from an email opens in Safari instead.
            </p>
            <p>
              Everything comes over by itself: dates, exams, timetable, calendar link, results, today’s plan and every setting. Sync runs
              when you open the planner, a few seconds after each change, when you are back online and every 5 minutes. The dot on the round
              button at the top shows its state. If two devices change the same setting, the later change wins; results from all devices are
              kept.
            </p>
            <h3>Put the planner on your home screen</h3>
            <p>
              On the iPad or iPhone, open the planner in Safari, tap <b>Share</b> and then <b>Add to Home Screen</b>. It then opens like an
              app, full screen, with its own icon, and updates itself. On Android and in Chrome on a computer, use <b>Install app</b> in the
              browser’s menu.
            </p>
            <h3>Two devices side by side</h3>
            <p>
              Study with the planner on one iPad and ATPLQ on the other, and swap them whenever you like. Switch on{' '}
              <Link to="/settings#set-together">Settings → Second screen</Link> once, and open the planner once in Safari on each iPad where
              you use ATPLQ (in Chrome on a laptop), signed in to the same account. From then on <b>Prepare</b> goes to the device where
              ATPLQ is in front, and says which one. You tap <b>Start Test</b> there. A few seconds after the test the result waits in the
              planner to be checked. Both devices need internet, and both pages have to stay in front: iPads pause what is in the
              background.
            </p>
            <h3>ATPLQ on the iPad or iPhone</h3>
            <p>
              Safari can do what the extension does on a laptop, with the free app <b>Userscripts</b>. Set it up once per device under{' '}
              <Link to="/settings#set-ios">Settings → iPad &amp; iPhone</Link>. Then <b>Prepare in ATPLQ</b> on a set opens New Test filled
              in, and you still tap <b>Start Test</b> yourself. After a test, switch to your open planner tab, check the result and add it.
              It works in Safari, not in the ATPLQ app.
            </p>
            <p>
              The planner on your Home Screen opens ATPLQ in Safari, too, once you have an account and Safari is set up. If a small window
              opens instead, tap the compass in it to move the page to Safari. For your results to come back by themselves, switch on{' '}
              <Link to="/settings#set-together">Settings → Second screen</Link> and open the planner once in Safari, signed in to the same
              account. After a test, just switch to the planner on your Home Screen: the result waits there to be checked, and the count per
              question comes along.
            </p>
            <h3>Without a network</h3>
            <p>
              Once you have opened the planner on a device, it also opens and works there without a network, on a plane or with poor school
              Wi-Fi. A small <b>Offline</b> sign shows in the bar. Everything you save stays on the device; sync with your other devices
              catches up as soon as you are online again.
            </p>
            <h3>Enter results on the iPad or iPhone</h3>
            <p>
              Tap <Link to="/add">Add a result</Link> on Today or History, or <i>Enter the full result</i> on a planned set. Pick the bank,
              the kind of set, the subject and the topics you practised, then type what the bank shows at the end: the number of questions,
              the correct answers (or the score in %), the questions left unanswered and the minutes. The score, wrong answers, the 75 %
              pass mark and the seconds per question appear while you type. For a test over several topics you can enter the score per
              topic, so weak topics show up on Progress. Tap a result on History to correct or delete it.
            </p>
            <h3>Reminders</h3>
            <p>
              The planner can send a notification when today’s sets are still open, at the times you pick: “2 of 4 sets still open today”
              with what is left. Nothing comes on rest days or once everything is done. Reminders are kept in your account, so you need to
              be signed in.
            </p>
            <ol className="big">
              <li>
                On the iPhone and iPad, put the planner on the Home Screen first (above) and open it from there: iOS only lets Home Screen
                apps show notifications.
              </li>
              <li>
                Open <Link to="/settings#set-remind">Settings → Reminders</Link>, pick any times and press <b>Turn on reminders here</b>.
                Allow notifications when asked. Do this on each device that should remind you.
              </li>
              <li>
                A reminder service checks every 5 minutes for what is due, so a message may come a few minutes after its time, but it comes
                once. <b>Send a test</b> sends one to all your devices with reminders, also when nothing is open.
              </li>
            </ol>
          </SetCard>

          <SetCard id="backup" title="8. Backup">
            <p>
              Clearing the browser’s website data deletes the planner’s data on that device. Now and then, open{' '}
              <Link to="/settings#set-backup">Settings → Backup</Link>, press <b>Show backup</b>, and save the text in a file. To bring it
              back, paste the text into the box and press <b>Restore from text below</b>. When you are signed in, your account is a second
              copy.
            </p>
          </SetCard>

          <SetCard id="share" title="9. Share with friends">
            <p>
              The planner is free, and anyone can use it with the link: <ShareLink />
            </p>
            <ul>
              <li>
                <b>Everyone has their own data.</b> Each friend signs in with their own account (the window that greets them: email link,
                password or Google), and their plan, results, exams and settings are then the same on all their devices. No other user can
                see them. Without signing in, the planner keeps everything in that one browser.
              </li>
              <li>
                <b>Each friend starts with</b> section 1 above: their dates, study time and exams. The extension is the same download
                (section 6); each one installs it in their own browser.
              </li>
              <li>
                <b>FreeTAS is the school’s own bank:</b> its question counts per progress test are built in from the school’s exports, so
                they fit everyone in the same course. Friends who only use ATPLQ simply leave FreeTAS out.
              </li>
              <li>
                <b>Reminders</b> work for everyone with an account: Setup › Reminders on each device (section 7).
              </li>
            </ul>
          </SetCard>

          <SetCard id="help" title="10. Questions and problems">
            <dl>
              <dt>How do I find something quickly?</dt>
              <dd>
                Tap the magnifying glass at the top (or press <b>/</b>) and type a subject (<i>MET</i>), a topic (<i>050-02</i> or{' '}
                <i>wind</i>), a day (<i>15 Jan</i>, <i>Friday</i>), an exam, a page or a setting.
              </dd>
              <dt>How do I practise a topic that is not in today’s plan?</dt>
              <dd>
                Tap <b>Practise</b> next to the topic on Progress, or type <i>practise wind</i> into the search. Pick new questions, wrong
                answers or a mix and how many, then do the set like a planned one: the clicks, Prepare in ATPLQ, the timer and Mark as done
                are the same. It counts in full, and the next days adjust.
              </dd>
              <dt>I tapped Mark as done or Delete by mistake.</dt>
              <dd>
                Tap <b>Undo</b> at the bottom of the screen within a few seconds. Later: a result can be corrected or deleted under History.
              </dd>
              <dt>I marked a set as done and the extension read it too. Does it count twice?</dt>
              <dd>
                No. When a test from the bank fits something you entered that day (same topic, about the same questions and score), the
                review of new results says <b>Your own entry: replace it</b>: the bank’s record takes its place and the set stays done. Was
                it another test? Choose something else there. Older doubles are listed at the top of History, to count once at a tap.
              </dd>
              <dt>I have a question about the planner or my plan.</dt>
              <dd>
                Tap the speech bubble at the top (<b>Ask the planner</b>), or type your question into the search. An AI answers from this
                guide, in your language. With <b>Use my plan and scores</b> it also sees today’s sets, your scores and exam dates, never
                your name, email or notes; the chat is not saved. You need to be signed in, and there are 15 questions a day. It can be
                wrong, so check what matters here.
              </dd>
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
                Open a progress page with topic numbers in ATPLQ or FreeTAS and wait a few seconds. If it still doesn’t read anything, the
                page layout isn’t known yet (see Status of the readers); save results by hand meanwhile.
              </dd>
              <dt>The planner doesn’t pick up the extension’s data.</dt>
              <dd>Open the planner in the same browser and profile where the extension is installed, and reload the page.</dd>
              <dt>My iPad shows old data.</dt>
              <dd>
                Tap the round button at the top on both devices: both should be signed in to the same account and say “Synced” (Sync now
                syncs at once). A red dot means sync failed: the menu says why. The device where you studied syncs a few seconds after each
                change, as long as it is online.
              </dd>
            </dl>
          </SetCard>
        </div>
      </div>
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
  goToPart(id);
}
