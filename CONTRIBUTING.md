# Contributing

Thanks for helping. These rules keep the planner working for everyone who relies on it daily, and keep several people (and their AI assistants) from stepping on each other.

## Workflow

1. **Open or pick an issue first** for anything larger than a small fix, so two people don't build the same thing. Say in the issue that you're on it.
2. **Branch from `main`**: `feature/<short-name>`, `fix/<short-name>` or `claude/<short-name>`. Never push to `main` directly; it deploys the live site.
3. **Keep pull requests small**: one feature or fix each. Big rewrites of the engine or the data format need agreement in an issue first.
4. **Run `npm run check`** before you push. CI runs the same steps and must be green.
5. **Review**: every pull request needs an approving review from the code owner (see `.github/CODEOWNERS`). Merge with "Squash and merge".

## Rules for the code

- **The engine is pure.** `src/engine/` and `src/domain/` must not touch React, the DOM, `localStorage` or the network. They take a state and a date and return data. That is what makes them testable.
- **Planning changes need tests.** Any change to how tasks, minutes, phases or reviews are worked out comes with a test in `src/engine/planner.test.ts` (or a new `*.test.ts` next to the file).
- **The data format is a contract.** `PlannerState` (`src/domain/types.ts`) lives in people's browsers and gists; `SyncPayload` (`src/shared/schema.ts`) is shared between the app and installed extensions. Adding an optional field is fine. Renaming, removing or changing the meaning of a field needs a version bump and a migration that keeps old data loading (`src/store/useStore.ts`, `src/import/jsonBackup.ts`).
- **The syllabus follows EASA.** Changes to `src/domain/syllabus.ts` (topics, question counts, exam times) cite their source in the pull request.
- **Formatting** is Prettier's (`npm run format`); don't argue with it by hand.
- **UI text is English.**

## Privacy and security

- Never commit login data, tokens, `.env` files, or pages saved from ATPLQ/FreeTAS. Put page snapshots for parser work in `samples/` (ignored by git) and turn anything needed for a test into a small fixture with made-up data.
- The extension only reads pages the user has open and only talks to the planner page. It never sends data anywhere else and never stores passwords. Keep it that way; new host permissions in `extension/public/manifest.json` need a reason in the pull request.
- Respect the terms of use of ATPLQ and FreeTAS: read only what the logged-in user can see, no bulk downloading, and no automated clicking except filling in New Test for a set you prepared and, once you switched it on, setting your own bookmark on the question you just answered. It never answers, starts or finishes a test.

## Working with Claude or another AI assistant

The assistant reads `CLAUDE.md` for these rules. You stay responsible for what it writes: read the diff before you open the pull request, and mark the pull request as AI-assisted in the template.
