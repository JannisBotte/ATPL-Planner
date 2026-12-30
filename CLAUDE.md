# Notes for Claude

ATPL Planner: a browser-only React/TypeScript app that plans ATPL theory study day by day, plus an MV3 browser extension that reads ATPLQ and FreeTAS statistics. Read `README.md` for the layout and `CONTRIBUTING.md` for the team rules; they apply to you too.

## Commands

- `npm run check`: format check, types, tests, app build, extension build. Run it before every commit; it must pass.
- `npm run format`: apply Prettier.
- `npm test`, `npm run dev`, `npm run build:extension` for single steps.

## Rules

- Work on your own branch and open a pull request into `main`; never push to `main` (it deploys the live site). Keep each pull request to one change.
- `src/engine/` and `src/domain/` stay pure: no React, DOM, storage or network. Every change to planning behaviour gets a test.
- Do not rename, remove or change the meaning of fields in `PlannerState` (`src/domain/types.ts`) or `SyncPayload` (`src/shared/schema.ts`) without a version bump and a migration so existing users' data still loads. Optional new fields are fine.
- Do not add host permissions to the extension manifest, new dependencies, or network calls beyond the GitHub gist API without saying why in the pull request.
- Never ask for or handle ATPLQ/FreeTAS passwords or GitHub tokens. Page snapshots go in `samples/` (git-ignored) and are never committed; test fixtures use made-up data.
- UI text is English.
- A new feature or a larger change users should know about gets an entry at the end of `NEWS` in `src/ui/news.ts`: briefly what is new, and what they have to do or set differently (or nothing). It is shown once when the planner opens. Small fixes stay out.
- Don't change syllabus figures (`src/domain/syllabus.ts`) without a cited source.
