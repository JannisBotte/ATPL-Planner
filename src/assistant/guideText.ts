/** The Guide page as text, for the assistant. Made by `npm run guide`; do not edit by hand. */
export const GUIDE = "‹ Setup\n\
Guide\n\
How the planner decides, and how you use it.\n\
\n\
## 1. Set up in 10 minutes\n\
\n\
Do this once on the device you use most (normally your laptop).\n\
- Settings → You and your dates: your name, the day you start planning and the last day of the course.\n\
- Settings → Study time: how long you can study on a school day, a day off and a full study day. Be honest; the plan fills exactly this time.\n\
- Settings → ATPLQ: the country and question filter you use in ATPLQ (for example Germany (LBA) and Only real exam questions). The click instructions use them.\n\
- Exams: add every progress test with + Progress test and the LBA with its first and last day. LBA exams on dates weeks apart, or a resit, are one LBA sitting each: in between, the plan works only on the subjects still to come. For a progress test, say how many prep days you get and whether there is school during them.\n\
- Timetable: import your timetable: paste the calendar link from FreeTAS (best, it stays up to date), or upload a calendar file or a PDF. Check the entries and press Import. See Your timetable and the course.\n\
- Progress: tap a subject (or choose Table) and mark those you have already finished as Finished. Subjects with lessons in the timetable count as In class by themselves.\n\
- Optional but recommended: install the browser extension and set up sync with your iPad.\n\
The checklist on Today shows which of these steps are still open.\n\
\n\
## 2. Your daily routine\n\
\n\
- Open Today. You see a list of question sets in the order to do them. The first open one is marked Up next and already unfolded.\n\
- Work through each set. Every card says:\n\
- the bank (ATPLQ or FreeTAS) and the kind of set: new questions, after the lesson, review, wrong answers, mixed, mock exam or last 100\n\
- the subject and how many questions, with the time it should take\n\
- numbered steps: exactly what to click, e.g. Open ATPLQ › MET, Topic 050-09, My progress: Unseen\n\
- Why today: the reason the planner chose it\n\
- To start a set, tap Open ATPLQ ↗ (or FreeTAS) at the top of it: the bank opens in a new tab (start the set’s timer when you begin). On a laptop with the extension (0.8.0 or newer), Prepare in ATPLQ goes further: ATPLQ comes to the front with the New Test form filled in for the set (subject, real exam questions, My progress, only the set’s topics, the number of questions, and your countries from Settings). Check it and click Start Test yourself; anything it could not set is named in a banner. On the iPad or iPhone the same works in Safari: see Laptop, iPad and iPhone.\n\
- After a set, enter Questions done and Correct %, optionally Minutes, and press Mark as done. The next set opens by itself. With the extension, ATPLQ and FreeTAS results also arrive by themselves the next time you open the planner.\n\
- Did something extra? Open Did more than planned? at the bottom of Today so the planner knows.\n\
- Less time than usual? Under the sets, Other time today makes today a rest day or gives it 30 min, 1 h or more. The sets shrink to fit, and the next days take up the rest. As usual undoes it. The same choice is on every coming day’s page. In the evening, when more is open than fits, one line offers to plan just what still does; when your day ends it learns from your results.\n\
- Want a day for one subject? Focus day (also on every coming day’s page) is optional: pick the subject and Mostly (about 70 % of the day, the rest keeps the other subjects going) or All day (only that subject; other reviews move to the next days). It also works for a subject not taught yet. Off undoes it. The calendar marks focus days.\n\
- Start timer in a set counts your study time; its minutes go into the result. After 50 minutes of focus it suggests a 10 min break (change it under Settings › Study time). Breaks do not count as study time. While it runs, a small pill at the bottom of every other page shows the time; tap it to go back to the set.\n\
- Want to remember something about a topic? Open a set and tap Add a note, or tap the pencil next to a topic on Progress. The note shows up whenever that topic is in a set again, and it syncs with your other devices. All your notes, by subject, are under Your notes at the end of Progress: good to read before a test.\n\
- Hard to get going? Tap Just 15 minutes on Today: it starts the timer on the next set, and after 15 minutes you may stop, the day counts. After an empty study day Today says so calmly (never miss twice) and shows your own reason, which you write under Settings › Motivation.\n\
- Keeping going is one card beside the sets (below them on a phone), with three simple rules. A study day with a set done makes your run longer, and with every set done it is golden. Seven days in a row or the week’s mission bring a joker (two at most): it makes up for a missed day by itself; rest days never count against you. Every set brings today’s flight further, and the next day starts where you landed. Every question counts towards your next rank, and higher ranks fly larger aircraft farther: a cadet starts in a small Cirrus. Each Monday brings one mission that fits where you stand.\n\
- The Logbook has the rest: all your flights on a globe (its corner arrows fill the screen, with your aircraft and passport), your licence with a stamp for each subject passed in a progress test, exam-ready or passed in the LBA, and your badges. Switch it all off under Settings › Motivation.\n\
Good to know\n\
- The plan follows every change by itself: a result, an exam, a lesson, a setting or an import, also from your other devices. Sets you have done today stay as they are; the open ones and the days ahead adjust.\n\
- Results drive the plan: below 75 % a topic comes back the next day, from 85 % the gaps get longer (1, 3, 7, 14, 30 days). Saving results is what makes the plan good.\n\
- How long a set takes comes from your own times: your pace in the subject, made finer by the topic, the subtopic and whether the questions are new or wrong answers. The more timed questions a topic has, the more its own pace counts; newer sets count more. The number of questions follows from that time. The extension reads the times by itself; for results you type, add the minutes. Progress → Your pace shows what it found, and Settings → My pace switches it off.\n\
\n\
## 3. Your timetable and the course\n\
\n\
### Import it once\n\
- In FreeTAS, look for the option to subscribe to or export your calendar and copy the link (it often starts with webcal:// or https://). Treat it like a password: anyone with it can see your timetable.\n\
- Open Timetable, choose Calendar link, paste it and press Load. If the browser blocks the link, install the extension and try again, or download the calendar as an .ics file and use Calendar file. A PDF of the timetable works too.\n\
- Check the list: subject, type (lesson, self-study, free day, progress test) and, if you know them, the topics. Untick what doesn’t belong. Press Import. Your corrections are remembered for later updates.\n\
With a link, the timetable updates by itself each time you open the planner (at most every few hours), so changes from school arrive without you doing anything. Progress tests found in the calendar are added under Exams; check their subjects there.\n\
### How the plan follows your lessons\n\
- The calendar only knows the subject, not what a lesson covered, so the planner does not guess topics for questions. In a subject you have in class, new questions come on the topics you set for its lessons and on those you already practise.\n\
- ATPLQ is the main bank, for the LBA: new questions, the evening after a lesson and the spaced reviews are all ATPLQ. New questions go first where the gap is biggest: topics you have seen least, and among those the ones that count most in the exam (“counts a lot in the LBA” on the set).\n\
- Bookmarks in ATPLQ, set while you answer, keep what the score does not show: your guesses. The steps of a set say when to open them again. See Bookmarks in ATPLQ.\n\
- Want a lesson’s questions that evening? Press Set topics on the lesson on Today (or under Timetable › Edit) and tick what it covered, down to subtopics. That evening it gets an ATPLQ set, and a short review the days after.\n\
- Only what you have had. In a subject you have in class, questions and reviews come only on topics of your lessons, topics you chose for a test of your own and those you tick as had. A set of the planner’s or a broad test does not count: then Today asks you once. Set topics or single subtopics on a lesson in the Timetable, or open the subject on Progress and tick them there; untick what you have not had yet. All opens once you set the subject to Finished or the course’s lessons are over. In the prep days of a progress test, FreeTAS also brings topics nobody ticked or unticked.\n\
- FreeTAS after a lesson and before a progress test: set the topics of a lesson and that evening its FreeTAS questions come first (at most half the day, the rest the next two days), then ATPLQ on the same topics. Before a progress test the planner starts on the test’s own FreeTAS questions (the ones the school’s bank has for that test) as many days ahead as it takes to get through them calmly, at least in the prep days you set. Otherwise only ATPLQ.\n\
- PT6 asks all progress tests. Before it, FreeTAS goes to your wrong answers from all of them first, then their reviews, then questions you have not seen, in the share of the day set for FreeTAS. It starts early enough for your wrong answers, at the latest in its prep days. The last day before a test brings only its subjects and four hours at most, unless you set another time.\n\
- After a progress test, enter your results on Exams. The next days bring one ATPLQ set on your lowest subject (its wrong answers), until you have practised it once; then the plan goes on as usual.\n\
- What the week changed stands in the week card on Today on Sundays and Mondays: the subjects that moved most, and what the next week holds.\n\
- How it’s going, in the week card on Today, is new every Sunday and Wednesday: what is solid, what needs work and how much you do. Signed in, you can let the assistant write it; it then gets only these figures, never your name.\n\
- How long you stay sharp. When your results show on several days that your score falls after so many hours of study, longer days start with new and hard topics. Progress › Your pace says so.\n\
- Missed a day or two? Nothing piles up: the time left open is spread over the next days, at most a quarter more a day, and Today says so (“Catching up”). Switch it off under Setup › Settings › Learn from me. A single set you did not get to comes back through its topics in a later set; once you have practised them, “Sets done” counts it too.\n\
- After an exam, Today asks for your scores (or enter them under Exams). A weak subject then gets more room in the plan. From three subject scores on, the planner also compares them with your practice in the four weeks before: if exams go less well than practice, the LBA estimate counts your practice lower, by 10 % at most.\n\
- The day before an exam, Today links to your sheet: your notes and the topics with the most wrong answers still open, on one page to read that evening. Write notes under a topic on Progress, or right on the sheet.\n\
- If the LBA were today, at the top of Progress, says how many subjects you would likely pass and which topic helps most now.\n\
- Doing more than planned is fine: every question you answer counts, and the next days adjust. When all sets are done, Today shows what comes next.\n\
- The evening before: Tomorrow in class on the Today page, a 2-minute read with no questions: what each topic of the next lessons is about, a few key points, and the subtopics FreeTAS asks most about (from its figures, or your question counts). On a Friday it shows Monday’s lessons.\n\
- Long school days leave less time than short ones: the plan uses the lesson times (6 hours of class or more count as a full school day).\n\
- Before a progress test: in the three weeks before it, its subjects get more and more weight in ATPLQ too; FreeTAS takes up to the share set under Settings (60 % by default) of those days.\n\
### Question counts\n\
How many questions a subject, topic or subtopic has is what you enter under Question counts, for ATPLQ (with your filters) and FreeTAS. Enter the subjects once; topics and subtopics are optional. FreeTAS counts every question it keeps: when the extension reads other counts there, the planner offers them in the confirm dialog (and on the Question counts page) to take over; counts you typed yourself are left as they are unless you tick them. Empty fields are estimated from the syllabus weights and marked as an estimate.\n\
### Reviews (spaced repetition)\n\
Every topic you practise comes back as a review, at growing gaps: by default after 1, 3, 7, 14 and 30 days. A score at the mark (75 %) moves it one step on, 10 points more skip a step. After a weak score it comes back sooner (one step back). Practising a topic long before its review is due does not push it away. Before a PT or the LBA the gaps shrink, so every topic of the subject comes back in time. The gaps also follow you: a topic you still know well comes back later, one you forget quickly sooner (Progress › Your pace shows which). Progress shows the reviews of the next 7 days. New questions of a topic start with the subtopic you score worst in, then go on in the order of the syllabus.\n\
In Settings → Reviews pick Gentle, Standard or Intense. If you like, also set the mark to move on, what happens after a weak score and how much of the day reviews may take. Your own gaps are under Advanced.\n\
Topics\n\
Calendars often only name the subject. The planner then estimates the topic of each lesson from the order of the lessons (shown with ≈). Where you know the real topic, set it under Edit on the Timetable page: the plan gets more precise.\n\
\n\
## 4. Bookmarks in ATPLQ\n\
\n\
You mark only one thing yourself: a question you guessed. Everything else happens by itself.\n\
### What you do\n\
- Right, and you knew it: Nothing.\n\
- Wrong: Nothing. Read the explanation; ATPLQ remembers it.\n\
- Right, but guessed or unsure: Tap the bookmark and choose Review later, best before you answer: ATPLQ goes on at once when you are right.\n\
### What happens by itself\n\
- Wrong waits for the next review\n\
- Right once goes into Review later\n\
- Right on a second day is safe and leaves it when you next see it\n\
- A test with Incorrectly answered? Every question you get right there goes into Review later, unless it is safe already. If the extension did not see how the test started, it asks once: tap Yes. The bookmark is there before you answer and goes again if you are wrong.\n\
- Guesses leave Review later once you get them right on another day.\n\
- Wrong three times? The question goes into Last look and is safe only after three days right. When several in one subtopic do this, your next set there says what to read first.\n\
- A calculation or chart you got wrong also goes into Calculation or Chart, if you switch that on. The extension goes by given values and the words of the question, and leaves out what is not clear.\n\
- Many right only once? The topic comes back earlier.\n\
- In an exam answers are only counted. Nothing is said or marked.\n\
### When you see them again\n\
- Every review: Each set gets only the tests it needs that day. Bookmarks come when at least five questions in a topic are due again: three days after you got them right once, all of them in the ten days before an exam. Wrong answers come from three on. New questions fill up the rest. Why today on the set says what was found.\n\
- Guesses you saved yourself: These are not counted. Tap Bookmarks here too? on a set when you want them.\n\
- The evening before an exam: You read Last look, nothing else.\n\
### Set up once\n\
- In ATPLQ, create a bookmark category called Last look. Review later is there already.\n\
- Tick Set Review later and Last look for me under Settings → Bookmarks. It needs the extension, or on iPad and iPhone the Safari script.\n\
- If you like: create Calculation and Chart in ATPLQ and tick Sort wrong answers in the same place.\n\
Extra categories, if you like\n\
Skip these at first. If one helps you, create it in ATPLQ under the name in Settings → Bookmarks. Your sets name only those that fit the subject. You set and remove them yourself, except Calculation and Chart when those are sorted for you.\n\
- Calculation: The way to the answer took too long, or you lost it halfway. Again: in reviews: do two or three again on paper.\n\
- Chart: You misread a graph, table, map or weather chart, or did not know where to start. Again: in reviews: do two or three again with the chart in hand.\n\
- By heart: A limit, number, definition or formula you simply have to know. Again: after every mock and last-100 set.\n\
- Trap: You know the topic, but the wording got you: NOT, EXCEPT, two answers almost the same. Again: after every mock and last-100 set.\n\
- Ask: The explanation does not help: something for your instructor. Again: the evening before the next lesson of the subject.\n\
Without the extension or script\n\
Then you do three things yourself:\n\
- A wrong question right again, but you were not sure: save it in Review later. It leaves Incorrectly answered at once.\n\
- Right again from Review later on another day: take it off.\n\
- Wrong for the third time, or still open after a mock: save it in Last look.\n\
\n\
## 5. What each page does\n\
\n\
- Today: Today’s sets with click instructions, your lessons today, saving results, extra questions. Tap the exam or phase tile for Exams or the Calendar.\n\
- Calendar: The plan for 2, 4 or 8 weeks: exams, lessons and load per day, with a sum under each week. Swipe sideways, or press the arrow keys or buttons, for later weeks and for the ones behind you: those show what you did and your score. Tap a day for its plan and results; there the same moves go from day to day. With Plan rest days you tap days off; the planner moves their work to other days.\n\
- Progress: Three parts. Subjects: how the LBA would go today, then a tile for each subject: the ring shows how many of its questions you have seen, the columns your score in each topic. The score of a subject is what an exam would show today: every topic by its share of the questions, and half of it your last two mocks once you have some. Tap a tile for its topics, FreeTAS score and mocks, or choose Table for all subjects in a list. A subject is exam-ready at 85 % and up. Tap a topic under Needs work or Coming reviews to open it in its subject, or a day of the coming reviews to see only its topics; both are under To work on. Your pace: whether you see every question before the mock weeks, your time for one question next to what the exam gives you, and your last weeks.\n\
- History: Every result by day: time, bank, subject and topic, kind of set, number of questions and score. Filter by subject, bank and period. From 15 December to 6 January a card looks back on your year.\n\
- Exams: Progress tests and LBA exam days, with your score and the questions seen per subject; tap one to open it on Progress. Until FreeTAS for a test starts, that is ATPLQ on the topics you have had. Before a progress test the plan works through its FreeTAS questions; before the LBA come mock exams and, in the last days, one final check per subject (up to the last 100 real questions). After a mock, Today says whether it was a pass and which topics cost the most. Between the last lesson and the mocks, each day has one short set at Exam pace: 20 questions in the time the exam gives, in a subject where you still take longer.\n\
- Timetable: Import and check your timetable; lessons, self-study, free days and holidays, with times and topics.\n\
- Settings: Dates, study time, speed, ATPLQ filters, extension status, sync and backup.\n\
The tabs are for every day: Today, Calendar, Progress and History. Everything you set once (timetable, exams, question counts, settings) and this guide are under Setup.\n\
\n\
## 6. Browser extension\n\
\n\
The extension reads your progress in ATPLQ and FreeTAS while you are logged in there, and hands it to the planner the next time you open it in the same browser. You don’t type anything in. Your passwords never leave your browser, and the extension sends data nowhere except to your planner: on this page, or, with Second screen switched on, to your planner on another device by way of the planner’s own service.\n\
It works in Chrome, Edge and Firefox on a computer. Browsers on iPad and iPhone can’t run it; there you enter results with Add a result and use sync to see what the laptop read.\n\
Download the extension (.zip)\n\
### Install in Chrome or Edge\n\
- Download the zip above and unzip it into a folder you keep, for example Documents/atpl-planner-extension. Don’t delete the folder afterwards; the browser loads the extension from it.\n\
- Open chrome://extensions (Edge: edge://extensions) by typing it into the address bar.\n\
- Switch on Developer mode (top right in Chrome, left side in Edge).\n\
- Click Load unpacked and choose the unzipped folder (the one that contains manifest.json).\n\
- Click the puzzle icon in the toolbar and pin “ATPL Planner Sync”, so you can see its status.\n\
Chrome may show a note about developer-mode extensions when it starts. That is normal for extensions not installed from the store; close it.\n\
### Install in Firefox\n\
- Download and unzip the extension as above.\n\
- Open about:debugging#/runtime/this-firefox.\n\
- Click Load Temporary Add-on… and choose manifest.json in the unzipped folder.\n\
Firefox removes temporary add-ons when it closes, so you repeat step 3 after each restart. Chrome or Edge are easier.\n\
### Use it\n\
- Log in to ATPLQ (app.atplquestions.com) and FreeTAS (freetas.ai.studio) as usual.\n\
- Use them as you always do. There is no special page to open: the extension reads whatever the sites load and show, also when you switch subjects or answer questions.\n\
- Click the extension icon. Green means figures were read; orange means the site was opened but nothing was recognised yet.\n\
- Open the planner in the same browser. When something new was answered, a line at the top asks whether to add it. Review shows each topic with the number of new answers, your score and the set of today it counts as; tick what you want and press Add. Added sets are ticked off on Today, and everything appears on the History page with time and score. In Settings → Browser extension you choose how results get in: after you confirm them, straight away, or only what you enter yourself (with Add a result on Today and History).\n\
If nothing is recognised\n\
The extension knows topics by their syllabus code (050-09-01) or their exact name (Icing) next to your counts. If a site shows them differently, open Outline for the developer in the extension’s window: it lists the structure of what the site loaded, without your figures. Look it over, remove anything personal and send it to whoever maintains the planner, so the reader can learn the layout. Until then, save your results with Add a result.\n\
### Update the extension\n\
Download the zip again, replace the contents of your folder with it, then press the reload arrow on the extension’s card in chrome://extensions. The planner tells you when a newer extension is ready (a yellow line at the top, and in the extension’s window); the bottom of every page shows which versions you are using.\n\
While ATPLQ or FreeTAS is open, also in a tab in the background, the extension keeps reading: it looks at the page every minute and loads your statistics again every 5 minutes (only addresses the site itself used, with your existing login). You can switch that off in the extension’s window. The planner itself updates on its own when you open it.\n\
FreeTAS keeps your finished quizzes in the browser. The extension reads them from there too, whatever page is open, so each quiz is added on the day and at the time you took it, with its own score, and a progress-test simulation counts as a mock exam. A quiz you took on another device is offered once it reaches this browser. Quizzes you leave out are not offered again.\n\
\n\
## 7. Laptop, iPad and iPhone\n\
\n\
Your data lives in the browser you use. To see the same plan on several devices, sign in on each of them with the same account: the window that greets you, the round button at the top, or Setup › Your account. Use an email link, a password or Google. The first time, what that browser holds goes into your account. In the planner installed on the home screen of an iPad or iPhone, sign in with a password or Google, because a link from an email opens in Safari instead.\n\
Everything comes over by itself: dates, exams, timetable, calendar link, results, today’s plan and every setting. Sync runs when you open the planner, a few seconds after each change, when you are back online and every 5 minutes. The dot on the round button at the top shows its state. If two devices change the same setting, the later change wins; results from all devices are kept.\n\
### Put the planner on your home screen\n\
On the iPad or iPhone, open the planner in Safari, tap Share and then Add to Home Screen. It then opens like an app, full screen, with its own icon, and updates itself. On Android and in Chrome on a computer, use Install app in the browser’s menu.\n\
### Two devices side by side\n\
Study with the planner on one iPad and ATPLQ on the other, and swap them whenever you like. Switch on Settings → Second screen once, and open the planner once in Safari on each iPad where you use ATPLQ (in Chrome on a laptop), signed in to the same account. From then on Prepare goes to the device where ATPLQ is in front, and says which one. You tap Start Test there. A few seconds after the test the result waits in the planner to be checked. Both devices need internet, and both pages have to stay in front: iPads pause what is in the background.\n\
### ATPLQ on the iPad or iPhone\n\
Safari can do what the extension does on a laptop, with the free app Userscripts. Set it up once per device under Settings → iPad & iPhone. Then Prepare in ATPLQ on a set opens New Test filled in, and you still tap Start Test yourself. After a test, switch to your open planner tab, check the result and add it. It works in Safari, not in the ATPLQ app.\n\
The planner on your Home Screen opens ATPLQ in Safari, too, once you have an account and Safari is set up. If a small window opens instead, tap the compass in it to move the page to Safari. For your results to come back by themselves, switch on Settings → Second screen and open the planner once in Safari, signed in to the same account. After a test, just switch to the planner on your Home Screen: the result waits there to be checked, and the count per question comes along.\n\
### Without a network\n\
Once you have opened the planner on a device, it also opens and works there without a network, on a plane or with poor school Wi-Fi. A small Offline sign shows in the bar. Everything you save stays on the device; sync with your other devices catches up as soon as you are online again.\n\
### Enter results on the iPad or iPhone\n\
Tap Add a result on Today or History, or Enter the full result on a planned set. Pick the bank, the kind of set, the subject and the topics you practised, then type what the bank shows at the end: the number of questions, the correct answers (or the score in %), the questions left unanswered and the minutes. The score, wrong answers, the 75 % pass mark and the seconds per question appear while you type. For a test over several topics you can enter the score per topic, so weak topics show up on Progress. Tap a result on History to correct or delete it.\n\
### Reminders\n\
The planner can send a notification when today’s sets are still open, at the times you pick: “2 of 4 sets still open today” with what is left. Nothing comes on rest days or once everything is done. Reminders are kept in your account, so you need to be signed in.\n\
- On the iPhone and iPad, put the planner on the Home Screen first (above) and open it from there: iOS only lets Home Screen apps show notifications.\n\
- Open Settings → Reminders, pick any times and press Turn on reminders here. Allow notifications when asked. Do this on each device that should remind you.\n\
- A reminder service checks every 5 minutes for what is due, so a message may come a few minutes after its time, but it comes once. Send a test sends one to all your devices with reminders, also when nothing is open.\n\
\n\
## 8. Backup\n\
\n\
Clearing the browser’s website data deletes the planner’s data on that device. Now and then, open Settings → Backup, press Show backup, and save the text in a file. To bring it back, paste the text into the box and press Restore from text below. When you are signed in, your account is a second copy.\n\
\n\
## 9. Share with friends\n\
\n\
The planner is free, and anyone can use it with the link: https://atpl-planner.web.app/ Share link\n\
- Everyone has their own data. Each friend signs in with their own account (the window that greets them: email link, password or Google), and their plan, results, exams and settings are then the same on all their devices. No other user can see them. Without signing in, the planner keeps everything in that one browser.\n\
- Each friend starts with section 1 above: their dates, study time and exams. The extension is the same download (section 6); each one installs it in their own browser.\n\
- FreeTAS is the school’s own bank: its question counts per progress test are built in from the school’s exports, so they fit everyone in the same course. Friends who only use ATPLQ simply leave FreeTAS out.\n\
- Reminders work for everyone with an account: Setup › Reminders on each device (section 7).\n\
\n\
## 10. Questions and problems\n\
\n\
- How do I find something quickly?: Tap the magnifying glass at the top (or press /) and type a subject (MET), a topic (050-02 or wind), a day (15 Jan, Friday), an exam, a page or a setting.\n\
- How do I practise a topic that is not in today’s plan?: Tap Practise next to the topic on Progress, or type practise wind into the search. Pick new questions, wrong answers or a mix and how many, then do the set like a planned one: the clicks, Prepare in ATPLQ, the timer and Mark as done are the same. It counts in full, and the next days adjust.\n\
- I tapped Mark as done or Delete by mistake.: Tap Undo at the bottom of the screen within a few seconds. Later: a result can be corrected or deleted under History.\n\
- I marked a set as done and the extension read it too. Does it count twice?: No. When a test from the bank fits something you entered that day (same topic, about the same questions and score), the review of new results says Your own entry: replace it: the bank’s record takes its place and the set stays done. Was it another test? Choose something else there. Older doubles are listed at the top of History, to count once at a tap.\n\
- I have a question about the planner or my plan.: Tap the speech bubble at the top (Ask the planner), or type your question into the search. An AI answers from this guide, in your language. With Use my plan and scores it also sees today’s sets, your scores and exam dates, never your name, email or notes; the chat is not saved. You need to be signed in, and there are 15 questions a day. It can be wrong, so check what matters here.\n\
- Today shows nothing to do.: Check that you added at least one LBA exam day, that your planning start date has passed, and that the subjects are not all marked To come on the Progress page. Rest days and exam days are free on purpose.\n\
- The plan is too much or too little.: Change the study time per day type in Settings: today’s open sets and the days ahead follow at once.\n\
- The click instructions don’t match ATPLQ.: Check the country and question filter in Settings → ATPLQ.\n\
- The extension says “not read yet”.: Open a progress page with topic numbers in ATPLQ or FreeTAS and wait a few seconds. If it still doesn’t read anything, the page layout isn’t known yet (see Status of the readers); save results by hand meanwhile.\n\
- The planner doesn’t pick up the extension’s data.: Open the planner in the same browser and profile where the extension is installed, and reload the page.\n\
- My iPad shows old data.: Tap the round button at the top on both devices: both should be signed in to the same account and say “Synced” (Sync now syncs at once). A red dot means sync failed: the menu says why. The device where you studied syncs a few seconds after each change, as long as it is online.";
