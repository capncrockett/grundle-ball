# Testing Guide

Grundle Ball uses Jest and React Testing Library for unit/integration coverage and Playwright for browser smoke coverage. Unless noted otherwise, run commands from the repository root.

## Commands

```bash
# Diagnose installed prerequisites without modifying the checkout
npm run doctor

# Static checks and repository tooling tests
npm run verify:quick

# All non-browser checks, frontend/backend tests, and production build
npm run verify

# Complete flow including desktop/mobile and production-boundary browser tests
npm run verify -- --e2e

# Preview checks without executing them
npm run verify -- --list

# Jest (interactive/default)
npm run test -w frontend

# Jest as CI runs it
npm run test:ci -w frontend

# Matchup-history JSON/SQLite tests
npm run test -w backend

# Jest watch mode
npm run test:watch -w frontend

# Prettier check
npm run format

# Frontend + backend lint
npm run lint

# Frontend + backend TypeScript checks
npm run typecheck

# Production build
npm run build -w frontend
```

The shared runner stops on the first failed command and exits nonzero. It does not rewrite formatting, install dependencies, or refresh history. Verification and the npm Playwright scripts reject overlapping independent runs in the same checkout before starting work; nested browser tests inherit the verification runner's ownership. The local browser build is covered by the same guard. See the [agent workflow](docs/agent-workflow.md) for the task-to-test map, command scopes, and stale-lock recovery behavior.

### Playwright against local development

Install the browsers once in the cache used by the local script:

```bash
npm exec -w frontend -- cross-env PLAYWRIGHT_BROWSERS_PATH=0 playwright install chromium webkit
```

This command works in PowerShell and POSIX shells. Linux environments may also need Playwright's `--with-deps` installation option for OS libraries.

Run Playwright:

```bash
npm run test:e2e:local -w frontend
```

All Playwright scripts use the repo-local browser cache selected by `PLAYWRIGHT_BROWSERS_PATH=0`. The local script also sets `E2E_BASE_URL=http://localhost:5173`, starts Vite automatically (or reuses an existing local server), and runs the configured Chromium desktop and iPhone 12 projects. It also builds and serves the production app for the production-boundary project, which verifies that restricted tools are absent.

### Playwright against a deployment

```bash
# Uses the staging URL configured in frontend/playwright.config.ts
npm run test:e2e -w frontend

# Override the target
E2E_BASE_URL=https://example.invalid npm run test:e2e -w frontend

# Visible browser; set E2E_BASE_URL as needed
npm run test:e2e:headed -w frontend
```

The Playwright config loads `.env` from the repository root and then `frontend/.env`. If a protected Vercel deployment is targeted, `VERCEL_AUTOMATION_BYPASS_SECRET` must be set. A setup step (`tests/e2e/vercel-bypass.setup.ts`) sends it once to the deployment for Vercel's bypass cookie, which the tests then use. The cookie belongs to the deployment's host, so neither it nor the secret goes to Sleeper, ESPN, or other sites the pages call. The secret is kept as a GitHub Actions secret for the Preview workflow; keep it out of the repository.

## Current automated coverage

### Jest

- App routing, active navigation, the Grundle Ball header, Constitution route, and Beta redirects.
- Official Sleeper playoff rendering and its loading, empty, and error states.
- Grundle Bowl Beta Live and If-Today pages, including API failures.
- Standings and Matchups page rendering, loading, empty/partial data, and API failures.
- Matchups retain Sleeper scores when ESPN/player metadata fails and distinguish unavailable completion data from numeric scores, including zero.
- Historical draftboard season switching, keeper markers, provisional Team designations, and cross-season keeper-ledger grouping.
- Keeper-Adjusted ADP pool compression, occupied-slot repayment, multiple keepers, decimal interpolation, finite-board behavior, snake numbering, UDK CSV parsing, Sleeper identity resolution, live draft-tracker progress, on-demand refresh, Draft started polling, drafted-player hiding, and Draft Intel presentation.
- Mock-draft descriptive statistics, inclusive per-pick availability, undrafted players, sample denominators, the unique 10-ID source batch, pasted URL/ID parsing and deduplication, strict league-mock/post-lock filtering, exact complete-keeper-set checks, K/Defense/IDP mock-only rows, multi-select position buttons, selection controls, compact `round.pick` scan rows, expandable player detail, and separate Observed Mock ADP presentation.
- IDP Tier source integrity, big-play target selection within a tier, 70 percent availability cliffs, Sleeper ADP fallback timing, keeper and live-selection exclusion, streaming classification, and the compact Tier 1 plus Tier 2 Draft Plan presentation.
- Constitution rendering, table of contents, source content, and Markdown parsing.
- Bracket layout/cards, seed assignment, routing-related transforms, and score application.
- Sleeper transforms, official bracket resolution, player game status, stored matchup-history helpers, standings insights, playoff-race insights, and narratives.

Jest uses jsdom, React Testing Library, and MSW-backed fixtures. It excludes `frontend/tests/e2e/` through `frontend/jest.config.ts`.

### Node test runner

- Repository tooling checks cover untracked documentation, ignored artifacts, tracked deletions, malformed links, package/lockfile drift, prohibited Unicode dash punctuation, verification failure propagation, and structured setup diagnostics (`npm run test:tooling`).
- Scoped JSON and SQLite matchup-history replacement across overlapping league/season/week values.
- Automatic migration of the known unscoped SQLite shape to the 2025 league/season identity.
- CLI selector validation, alternate-league season resolution, and malformed upstream matchup rejection before writes.
- Canonical draft-history traversal, alternate current-league selection, and league-chain cycle rejection.

### Playwright

- `smoke.spec.ts`: primary routes, desktop navigation, compact mobile navigation with all controls inside 375px/390px viewports, Constitution anchors, the Grundle Ball header/footer, and preserved Sleeper scores during a visible ESPN failure.
- `production-boundary.spec.ts`: the public production build has no Draft Intel navigation, route, UDK source, Keeper-Adjusted ADP, draft tracker, IDP Tier source, IDP Draft Plan, or mock-draft feature text, while local development and protected staging retain the tool.
- `matchups.spec.ts`: mocked Sleeper/ESPN matchup data and week switching.
- `standings.spec.ts`: mocked 2026 preseason divisions without fabricated seeds or performance claims.
- `theme.spec.ts`: theme selection and persistence across reloads.
- `polls.spec.ts`: mocked polls function and Sleeper teams; voting from the header link through a recorded ballot, the remembered team, a closed poll's results, and no sideways scrolling on desktop or iPhone.
- Both Chromium desktop and the iPhone 12 device profile run for every Playwright invocation.

Most smoke checks target the configured deployment and therefore exercise its current API environment. The dedicated Matchups flow and ESPN error-path smoke intercept external API calls with fixtures for deterministic assertions.

## GitHub Actions behavior

- All workflows use `actions/checkout@v7`, `actions/setup-node@v7`, and Node 26.x, matching the root package engine.
- `.github/workflows/lint.yml` runs root formatting, lint, and typechecks on pull requests, `release/**` pushes, and manual dispatch. The lint and typecheck commands cover both workspaces: the frontend app and Jest tests, the Playwright specs (`tsconfig.e2e.json`), the frontend scripts and tool configs, the backend, and the `api/` function. The pre-commit hook runs the same lint and typecheck.
- The lint workflow also runs `repo:check` for root package/lockfile consistency and the repository's ASCII dash convention. Both repository and documentation checks include new, non-ignored files before staging.
- `.github/workflows/test.yml` runs the frontend Jest CI suite, backend matchup-history store tests, and the production Vite build on pull requests, `release/**` pushes, and manual dispatch.
- The test workflow also runs the Node repository-tooling tests.
- The Playwright job runs on pushes to `release/**`, pull requests targeting `main`, and manual dispatch. It starts the checked-out app locally and runs Chromium desktop and iPhone 12 coverage against that exact commit.
- `.github/workflows/preview.yml` runs when Vercel reports a successful Preview deployment. If the deployed commit is the head of a `release/**` branch in this repository, it runs the Chromium desktop and iPhone 12 browser tests against that preview with the `VERCEL_AUTOMATION_BYPASS_SECRET` GitHub secret. This is the only CI check of the real Vercel build and the polls function's Blob store (`polls.spec.ts` calls `/api/polls` unmocked). A failed Vercel build shows as the Vercel check instead, since there is no preview to test.

For a release, require the release-branch CI run against the checked-out local application, the Vercel check, and the Preview workflow to pass before merging to `main`. After deployment, run the smoke suite against the production URL to verify the real deployment and external API access.

## Known gaps

- [ ] No Jest coverage thresholds or coverage-report artifact are configured.
- [ ] The deployment smoke suite does not mock every external request, so it is useful for environment verification but is not fully hermetic.
- [x] Maintained Markdown has automated internal-link and stale-brand checks through `npm run docs:check`.
- [ ] Production-route smoke results are operational steps, not a current CI job.

Track implementation work for these gaps in `ROADMAP.md` or the relevant frontend/backend TODO file rather than marking them complete here without test evidence.
