# ATPL Planner

A day-by-day study planner for the EASA ATPL(A) theory exams (LBA). Every day it says **which question bank (ATPLQ or the school's FreeTAS), which subject, topic and subtopic, which filter to click and how many questions**, sized to the time you have that day.

It plans around:

- **Exams**: internal progress tests (PTs) with their prep days, and the LBA exam days with their subjects
- **The school timetable** (imported from the FreeTAS calendar link, an .ics file or a PDF): new questions on a topic the evening it is taught, a preview the day before a new topic, a review the day after, and less to do on long school days
- **Your results**: spaced repetition per topic (1-3-7-14-30 days; under 75 % a topic comes back the next day), even coverage across all topics, weak subjects first
- **Phases**: course, PT prep (FreeTAS first), full-bank sprint, mock-exam weeks, "last 100", exam eve

Everything runs in the browser. Data stays in `localStorage`; signing in with an account (Firebase) syncs laptop, iPad and iPhone and keeps the reminder settings. Reminders are sent by a Cloudflare Worker (`src/push/worker.ts`, `wrangler.jsonc`) that checks every 5 minutes and reads accounts with a service account key (its secret `FIREBASE_SERVICE_ACCOUNT`); Cloudflare deploys it from `main` with `npx wrangler deploy`. The GitHub job (`src/push/send.ts`, `.github/workflows/remind.yml`) sends the same messages and is only started by hand, to check reminders.

## Use it

The assistant ("Ask the planner") sends a signed-in user's question to the same Worker (`POST /ask`), where an open model on Cloudflare Workers AI answers from the Guide. With the user's consent a short summary of plan and scores goes along, never name, email or notes. The same address writes the short debrief on Today, twice a week and only once the user turns it on; the app shows it only when every number in it is one of its own (`src/engine/debrief.ts`). Nothing is stored except how many questions each user asked today; `src/assistant/budget.ts` stops before Cloudflare's free daily amount is used up. The app shows it only when `src/assistant/address.ts` holds the Worker's address.

Second screen (off by default): the planner on one device, ATPLQ on another. Both talk to the same Worker (`POST /link`, `src/link/`), which keeps one small box per account: prepared sets for 10 minutes, finished tests until a planner took them, the counts per question and the names of your bookmark categories. A planner signs in with its account; an ATPLQ page has a key of its own that can only fetch sets and counts and leave results. Switching it off or deleting the account empties the box.

Live at `https://atpl-planner.web.app` (Firebase Hosting). `.github/workflows/hosting.yml` builds every push to `main` with `SITE_BASE=/` and uploads it with `deploy-hosting.mjs`, signed in with the secret `FIREBASE_SERVICE_ACCOUNT`. The old address, `https://jannisbotte.github.io/ATPL-Planner/` (GitHub Pages, `deploy.yml`), stays up with a note on how to move.

The **Guide** page in the app explains setup, the daily routine, installing the browser extension (download on the Guide page) and sync with iPad/iPhone.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173/ATPL-Planner/
npm test           # planning engine tests
npm run build      # production build in dist/
```

## Layout

| Path                   | What                                                                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/domain/`          | Types, EASA syllabus (subjects, topics, subtopics), dates                                                                                                                                        |
| `src/engine/`          | Pure planning logic: `model` (coverage, scores), `phases`, `review`, `planner`, `clickpath`                                                                                                      |
| `src/store/`           | zustand store persisted to localStorage                                                                                                                                                          |
| `src/import/`          | Extension bridge, JSON backup                                                                                                                                                                    |
| `src/sync/`            | Account sync (Firebase), the old gist sync and the merge of two devices' data                                                                                                                    |
| `src/link/`            | Second screen: the box on the Worker that passes sets and results between a user's devices                                                                                                       |
| `src/assistant/`       | The assistant: its service on the Cloudflare Worker (sign-in check, daily limits, open models), what it is told, and the call from the app. After a change to the Guide page run `npm run guide` |
| `src/ui/`              | React pages: Today, Calendar, Subjects, Exams, Timetable, Settings                                                                                                                               |
| `src/ui/earth/`        | Globe, map pictures and aircraft; `models/` holds changed FlightGear models under **GPL version 2** (see its README), made by `tools/aircraft/`                                                  |
| `src/shared/schema.ts` | Data format between the extension and the app                                                                                                                                                    |
| `extension/`           | Browser extension that reads ATPLQ and FreeTAS while you are logged in; `safari.mjs` builds the same scripts for Safari on iPad and iPhone                                                       |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Work happens on branches and reaches `main` through reviewed pull requests; `npm run check` must pass.
