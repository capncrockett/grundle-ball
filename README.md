# Grundle Ball

Grundle Ball is the Grundle League dashboard: standings and playoff-race insights, weekly matchups, the official Sleeper playoff bracket, and the league constitution in one React app.

The official `/playoffs` page renders Sleeper's `winners_bracket` and `losers_bracket` without applying house routing, once Sleeper has recorded the final regular-season week; until then it opens on its If Today preview. The custom Champ Bowl / Keeper Bowl / Toilet Bowl proposal is preserved separately as the clearly labeled **Grundle Bowl Beta** at `/beta/grundle-bowl`; it is not the league's active playoff format.

## Features

- Standings, division summaries, seeding, and playoff-race insights.
- Weekly Sleeper matchups with ESPN-backed starter completion counts.
- Official playoff bracket derived directly from Sleeper.
- Canonical Sleeper draftboards from 2019 onward with Team-specific keeper history.
- Restricted Draft Intel on localhost and protected staging, with historical Team patterns, Keeper-Adjusted ADP from a timestamped UDK baseline, a live draft tracker, selected Sleeper mock observations, and tiered IDP timing.
- In-repo Grundle League constitution with a table of contents and downloadable review-draft PDF.
- Grundle Bowl Beta with Standings, If Today, and Live views of the custom bracket proposal.
- Responsive DaisyUI interface, selectable themes, and a compact deployment footer linking to the public repository.

## Tech stack

- React, Vite, and TypeScript
- Tailwind CSS and DaisyUI
- Jest, React Testing Library, MSW, and Playwright
- Node maintenance scripts with JSON and optional local SQLite matchup-history stores

## Getting started

Run these commands from the repository root:

```bash
npm install
npm run dev -w frontend
```

The development server defaults to `http://localhost:5173`.

`npm install` also activates the repository's Husky hooks. Before each commit, lint-staged runs Prettier on supported staged text files and stages the formatted result without touching unrelated unstaged files. The hook then runs `npm run lint` and `npm run typecheck` (about 20 seconds) and blocks the commit if either fails. Lint and typecheck cover the app, its tests (Jest and Playwright), the frontend dev scripts and tool configs, the backend, and the `api/` function.

## Quality checks

```bash
# Diagnose local prerequisites without changing the checkout
npm run doctor

# Static checks and repository tooling tests while iterating
npm run verify:quick

# All non-browser checks, tests, and the production build
npm run verify
```

For local end-to-end testing, run:

```bash
npm run test:e2e:local -w frontend
```

Playwright starts Vite automatically for this command, or reuses an existing local server.

`npm run verify -- --e2e` runs the complete verification flow including Playwright. `npm run verify -- --list` previews the commands. See the [agent development workflow](docs/agent-workflow.md) for a feature-to-test map and [TESTING.md](TESTING.md) for individual commands.

Playwright's default non-local target is the Grundle Ball staging deployment. Set `E2E_BASE_URL` to test a different deployment. See [`TESTING.md`](TESTING.md) for browser setup, CI behavior, coverage, and known gaps.

Production is hosted at <https://grundle-ball.vercel.app>. A live root check returned HTTP 200 with the title “Grundle Ball”; route-by-route production smoke coverage remains a release task.

## Routes

| Route                          | Purpose                                                                                      |
| ------------------------------ | -------------------------------------------------------------------------------------------- |
| `/standings`                   | Default landing page; standings, Outlook bars, division summaries, and playoff-race insights |
| `/playoffs`                    | Official Sleeper brackets once the regular season is final; If Today preview before then     |
| `/matchups`                    | Week-selectable matchups and starter completion counts                                       |
| `/history`                     | Historical draftboards and Team-specific keeper designations                                 |
| `/local/draft-intel`           | Restricted local/staging draft patterns, ADP, mock, and IDP planning tools                   |
| `/constitution`                | Current in-repo constitution and review-draft PDF link                                       |
| `/polls`                       | League polls: open, upcoming, and closed                                                     |
| `/polls/:pollId`               | One poll: vote as your team, see how many teams have voted, and the totals once it closes    |
| `/sister-league`               | Unlisted Sister League (separate ESPN league) outlook, bubble watch, and scoring             |
| `/beta/grundle-bowl`           | Opens the Beta's If Today view until the regular season is final, then Live                  |
| `/beta/grundle-bowl/standings` | Standings under the proposal, with Outlook bars by starting spot                             |
| `/beta/grundle-bowl/live`      | Beta custom bracket populated from playoff results once the regular season is final          |
| `/beta/grundle-bowl/if-today`  | Beta custom bracket seeded from current standings                                            |

Legacy `/playoffs/live` and `/playoffs/if-today` links redirect to the corresponding Beta routes.

## Data and configuration

- The browser calls Sleeper's public API directly. The Matchups page also calls ESPN's public NFL scoreboard endpoint to determine whether starters' games are complete.
- League polls are checked in at `frontend/src/content/polls.json`. Votes go through the site's one Vercel function, `api/polls.ts`, to a private Vercel Blob store. See [`docs/polls.md`](docs/polls.md) to add a poll or audit votes.
- League targeting is code-configured. `frontend/src/config/league.ts` exports the confirmed 2026 Sleeper league ID (`1385053148233621511`) used by every frontend page, the Playwright Matchups test, and the backend history updater's default. The updater can still target another league explicitly with `--league=<id>`.
- `frontend/src/data/matchupHistoryStore.json` is a checked-in snapshot used by standings insights. Every row carries a Sleeper league ID and season; the current rows are explicitly labeled as 2025 history, and Standings selects only the active league/season. The maintenance syntax is:

  ```bash
  npm run fetch:matchups -w frontend -- --week=14
  ```

  The maintenance script resolves the selected league's season, defaults to the JSON store, and replaces only the matching league/season/week. Set `MATCHUP_STORE=sqlite` to use its local SQLite adapter. Hosted persistence and scheduling remain tracked in [`backend/TODO.md`](backend/TODO.md).

- `frontend/src/data/draftHistoryStore.json` contains the canonical annual draft for every linked Sleeper season from 2019 onward. `/history` reads completed seasons from that archive and refreshes the active season directly from Sleeper. Refresh the archive with:

  ```bash
  npm run fetch:drafts -w frontend
  ```

- `frontend/src/data/sisterLeagueSnapshot.json` backs the unlisted `/sister-league` page for the Sister League, a separate, private ESPN league (not the Grundle League). It keeps only team names, records, points, seeds, and the regular-season schedule with weekly scores; the page simulates the remaining schedule in the browser for each team's Outlook bar (Bye, Playoffs, and Consolation shares) and Bubble Watch / Bye Chase narratives. Refresh it locally with the `espn_s2` and `SWID` cookies of an account in that league, set as `ESPN_S2` and `ESPN_SWID` in the root `.env` (gitignored; cookies are sent only to ESPN and never included in the snapshot):

  ```bash
  npm run sister:update
  ```

  The updater requires reviewed overrides for detected personal-name teams and rejects seeding settings the page cannot model. If the remaining schedule is incomplete, standings and conservative B-W bounds remain available, while odds and race narratives are withheld.

## Documentation

- [`AGENTS.md`](AGENTS.md): repository conventions and agent entry points
- [`docs/agent-workflow.md`](docs/agent-workflow.md): setup diagnostics, verification commands, and task map
- [`frontend/GUIDE.md`](frontend/GUIDE.md): frontend architecture, patterns, and commands
- [`docs/architecture.md`](docs/architecture.md): system boundaries and data flows
- [`docs/data-model.md`](docs/data-model.md): current TypeScript domain models
- [`docs/deployment.md`](docs/deployment.md): Vercel and release operations
- [`docs/versioning.md`](docs/versioning.md): semantic-versioning and release-branch policy
- [`docs/sleeper-api.md`](docs/sleeper-api.md): external API calls used by the app
- [`docs/polls.md`](docs/polls.md): adding polls, vote counting, and where votes are stored
- [`ROADMAP.md`](ROADMAP.md): active and deferred work
