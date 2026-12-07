# Frontend Agent Guide

This file is the working index for `frontend/`. Read the root `AGENTS.md` first for repository conventions, skills, and naming rules.

[AGENTS.md](AGENTS.md) is the standard frontend agent entry point. The repository [task map](../docs/agent-workflow.md#task-map) provides focused test routing, and `npm run doctor` / `npm run verify` provide setup diagnostics and the shared validation flow.

All frontend code, content, tests, and documentation must follow the root prohibition on Unicode em dashes and en dashes. Use the ASCII hyphen-minus (`-`) instead.

## Product boundary

Grundle Ball is the Grundle League dashboard, not only a playoff visualizer. Its primary features are standings/insights, weekly matchups, the official Sleeper playoff bracket, the league constitution, and league polls for business decided outside Sleeper.

The names around playoffs are intentionally distinct:

- `/playoffs` is the **official** bracket and mirrors Sleeper's `winners_bracket` and `losers_bracket` responses without custom routing.
- `/beta/grundle-bowl/*` is the **Grundle Bowl Beta**, which preserves the rejected Champ Bowl / Keeper Bowl / Toilet Bowl proposal.
- Keeper Bowl remains a legitimate middle-bracket and rule-history term inside that Beta proposal. It is not the application brand.

The 2026 vote is documented in `src/content/constitution.md` under “Rule & Vote History.”

## Current stack

- React 19.2, Vite 8.2, and TypeScript 5.9
- React Router 7.18
- Tailwind CSS 4.3 and DaisyUI 5.7
- ESLint 10 and Prettier 3.9
- Jest 30, React Testing Library 16, MSW 2.12, and Playwright 1.62
- Checked-in JSON matchup history with an optional local `better-sqlite3` maintenance adapter

## Commands

Run these from the repository root unless the command explicitly changes directory:

```bash
# Install all workspaces
npm install

# Vite development server (http://localhost:5173)
npm run dev -w frontend

# Production build and preview
npm run build -w frontend
npm run preview -w frontend

# Frontend + backend lint, or frontend only
npm run lint
npm run lint -w frontend

# Frontend + backend typecheck, or frontend only
npm run typecheck
npm run typecheck -w frontend

# Formatting
npm run format -w frontend
npm run format:write -w frontend

# Jest
npm run test -w frontend
npm run test:watch -w frontend
npm run test:ci -w frontend

# Playwright (configured deployment or local Vite)
npm run test:e2e -w frontend
npm run test:e2e:local -w frontend
npm run test:e2e:headed -w frontend

# Refresh selected matchup-history weeks
npm run fetch:matchups -w frontend -- --week=14
npm run fetch:matchups -w frontend -- --range=1-14

# Refresh canonical draft and keeper history
npm run fetch:drafts -w frontend
```

Matchup-history rows and replacement keys are scoped by league, season, and week. The checked-in snapshot contains labeled 2025 history; fetch commands can add 2026 weeks without overwriting the prior season.

See root `TESTING.md` for browser installation, CI triggers, and known gaps.

## Source map

```text
frontend/
├── public/docs/                       # Statically hosted constitution PDF
├── src/
│   ├── api/
│   │   ├── sleeper.ts                 # Typed Sleeper fetch functions
│   │   ├── espn.ts                    # NFL scoreboard/game completion
│   │   └── polls.ts                   # The site's /api/polls function
│   ├── bracket/                       # Grundle Bowl Beta template/routing engine
│   │   ├── types.ts
│   │   ├── template.ts
│   │   ├── routingRules.ts
│   │   ├── seedAssignment.ts
│   │   └── state.ts
│   ├── components/
│   │   ├── bracket/                   # Beta board/grid/tile components
│   │   ├── common/                    # Shared toggles, selectors, avatars
│   │   ├── history/                   # Historical draftboard and keeper ledger
│   │   ├── matchups/                  # Weekly matchup cards
│   │   ├── sleeperBracket/            # Official Sleeper bracket board
│   │   ├── GrundleBowlBetaLayout.tsx
│   │   └── ThemeSelector.tsx
│   ├── config/league.ts               # Shared 2026 league ID and playoff weeks
│   ├── content/                        # Constitution Markdown + parser, polls.json
│   ├── data/                           # Checked-in history, timestamped UDK ADP, and helpers
│   ├── draftIntel/                     # Restricted patterns, ADP, mocks, and IDP plan
│   ├── models/fantasy.ts              # Internal team/matchup/season models
│   ├── pages/                          # Route components and insight logic
│   ├── polls/                          # Poll types, vote counting, and time formatting
│   ├── sleeperBracket/                 # Official bracket resolution/types
│   ├── test/                           # Jest setup, MSW handlers, fixtures, helpers
│   └── utils/                          # Sleeper transforms and status/score helpers
├── scripts/pollsDevApi.ts              # Serves /api/polls during npm run dev
├── tests/e2e/                          # Playwright smoke, matchup, theme specs
├── jest.config.ts
├── playwright.config.ts
└── vite.config.ts
```

## Routes

- `/` redirects to `/standings`.
- `/standings` shows ranked teams, league-specific seeds, division summaries, and playoff-race insights.
- `/playoffs` shows Sleeper's official winners and consolation brackets, plus If Today Championship and Toilet Bowl previews with Bubble Watch, Bye Chase, and Division Races for Grundle League.
- `/matchups` shows a selectable week of scores and finished-starter counts.
- `/history` shows canonical annual draftboards and Team-specific keeper history.
- `/local/draft-intel` provides completed-draft patterns, Keeper-Adjusted ADP, mock observations, and an IDP plan. Vite includes it for local development and approved staging builds; runtime access requires localhost or the exact protected staging hostname.
- `/constitution` renders the current Markdown constitution and links the hosted review-draft PDF.
- `/polls` lists open, upcoming, and closed league polls; `/polls/:pollId` takes a team's vote and shows how many teams have voted, then the totals once the poll closes. Votes are anonymous.
- `/beta/grundle-bowl` opens `/beta/grundle-bowl/if-today` until Sleeper has recorded the final regular-season week, then `/beta/grundle-bowl/live`, matching the Playoffs page's default.
- `/beta/grundle-bowl/standings` is the Standings page (`StandingsPage` with a `StandingsView`) under the proposal: what each seed plays for, Outlook bars split by where each seed would start (`bracket/outlook.ts`), and a glossary where `x` marks a Champ Bowl spot.
- `/beta/grundle-bowl/live` applies real playoff outcomes to the custom Beta bracket once the regular season is final, and shows the shared not-live notice before then.
- `/beta/grundle-bowl/if-today` seeds the custom Beta bracket from current standings.
- Legacy `/playoffs/live` and `/playoffs/if-today` links redirect to the corresponding Beta routes.

The shared top navigation has seven public items: Standings, Playoffs, Matchups, History, Constitution, Polls, and Grundle Bowl (Beta). Local development and protected staging add Draft Intel, including its compact mobile icon.

## Runtime data flows

### Standings

1. Fetch league, users, and rosters from Sleeper.
2. `mergeRostersAndUsersToTeams()` resolves names, separate team/manager avatars, divisions, records, and points.
3. Before any completed games, render the Sleeper division assignments as preseason cards without ranks, seeds, ranges, or performance claims.
4. Once completed records exist, `computeSeeds()` applies the league-specific six-team playoff seeding rules.
5. Standings and playoff-race helpers derive displayed insights.
   Best/worst seed ranges and their clinch badges initially use conservative schedule-free bounds while Sleeper's pairings for the remaining regular-season weeks load separately. Then `utils/grundleSeedRanges.ts` hands the pairings to `utils/seedRanges.ts`, which searches every win/loss outcome of those games under the same seeding rules (ties ignored, points-for unknown). If the pairings fail to load or do not cover every remaining game, the conservative bounds remain. Optional schedule requests never delay the standings or bracket views.
   The Outlook column also loads each completed week's Sleeper scores. `utils/grundleOdds.ts` plays out the remaining pairings 10,000 times with the Sister League's model in `utils/seasonSimulation.ts` (each team scores around its own shrunk average with its own spread) and seeds every simulated finish under the `computeSeeds()` rules, including the points-for seed. Odds are withheld, shown as `-`, unless every team has a score for each game played and the pairings cover every remaining game. During the current regular-season week, the odds use Sleeper player projections scored under league settings, actual matchup scores, and the ESPN game clock. A page refreshes live inputs every 30 seconds while visible and reloads the official records after Sleeper posts the week. The historical model remains available if the live feed is incomplete. Each team's `SeasonOutlookBar` (`components/common/`) splits its simulated finishes into Bye (seeds 1-2), Playoffs (3-5), 6th Seed (the points-for seed, in a lighter orange), and Toilet Bowl (7-12), sized by share; tapping it shows the exact numbers and the overall Top 6 odds. The Sister League page uses the same bar with a Consolation segment. 100% and 0% appear only when the best/worst range has settled that segment.
   The table scrolls sideways only, at full height. `components/common/StickyTableHeader.tsx` pins a copy of its header row to the top of the window once the real one scrolls off: a header inside a sideways-scrolling box cannot stick to the page with CSS alone, so the aria-hidden copy sits outside the box, takes the real header's measured column widths, and follows its horizontal scroll. One column list renders both.
6. The checked-in `src/data/matchupHistoryStore.json` supplies latest stored margins used by best/worst and stat-correction insight logic only when its league and season match the active Sleeper league.

Standings does not query SQLite or a runtime backend. The checked-in rows are explicitly scoped to the 2025 league, so the 2026 page receives no history-derived stat-correction signal until a matching 2026 snapshot exists.

### Matchups

1. Fetch Sleeper NFL state and the all-players map.
2. For the selected week, fetch users, rosters, and matchups from Sleeper plus the ESPN NFL scoreboard.
3. `buildTeamGameStatusMap()` maps NFL teams to completed/not-completed.
4. `pairMatchups()` groups Sleeper rows and counts completed starters.
5. `buildLiveMatchData()` produces the actual-score data rendered by `MatchupCard`.

Player metadata and ESPN completion data are optional enrichments. If either fails, retain Sleeper scores, show a warning, and render starter completion as unavailable. Obsolete week requests cannot overwrite a newer selection. Numeric zero scores display as `0.00` on both sides.

Projected totals and matchup win probability are not part of `LiveMatchData`. Standings uses the weekly projection client for its live Outlook estimates.

### Official playoffs

1. Fetch the league, users, rosters, `winners_bracket`, and `losers_bracket` from Sleeper.
   The page opens on If Today until every roster's record reflects the final regular-season week (`regularSeasonFinal()` in `utils/grundleSeedRanges.ts`) or Sleeper reports a bracket result, then on Live. Before then, Sleeper's bracket only mirrors the current standings, so Live shows `PlayoffsNotLiveNotice` instead.
2. Build the roster-to-team display map.
3. `resolveBracketMatchups()` resolves direct participants, winner/loser placeholders, results, and placement metadata.
4. `SleeperBracketBoard` uses the Beta boards' proven three-column sizing, vertical distribution, card geometry, and responsive SVG winner connectors while leaving Sleeper's matchup graph untouched. Loser-fed placement games remain explicit without adding crossing connector clutter.

The If Today switch uses current league-specific seeds and season weekly scoring averages in `sleeperBracket/ifToday.ts`, independently of published bracket results. Seeds 1-2 receive byes; round one pairs 3 vs 6 and 4 vs 5. The Toilet Bowl includes seeds 7-12, byes for 11-12, and loser-fed paths toward 12th place, with the projected last-place team called out. Equal averages favor the better seed. Race panels share the Beta renderer and week-three gate; previews require completed games. Bubble Watch, Bye Chase, and Division Races only appear when the same schedule-aware best/worst seeds used by Standings (`utils/grundleSeedRanges.ts`) leave the race open. On the official Playoffs page, the same simulation as Standings (`utils/grundleOdds.ts`) adds playoff odds to Bubble Watch and bye odds to Bye Chase for each team the race names, shown in the panel header; the odds are omitted whenever Standings would withhold them. The Beta If Today page loads the same completed scores and shows the same odds. NFL state failures suppress race updates without blocking bracket views.

Do not feed official bracket data through the custom `bracket/` routing engine.

### Draft and keeper history

1. Import completed seasons from `src/data/draftHistoryStore.json`.
2. Refresh the active league's canonical `draft_id`, picks, users, and rosters from Sleeper.
3. Normalize both paths with `buildDraftHistorySeason()`.
4. Render the selected season through `DraftBoard` and group `is_keeper` picks by Team/player through `KeeperHistory`.
5. Flag a Team above two current keepers or a Team-player Keeper Cycle above two consecutive seasons.

The archive follows `previous_league_id` and uses each league record's `draft_id`, which excludes abandoned draft setup records. Current keeper designations remain labeled provisional until the draft is complete. Keeper history and Keeper Cycles use Sleeper roster ID as the persistent Team key rather than Manager identity. Keeper pricing, required-pick ownership, and deadline timing still require Commissioner review.

### Restricted Draft Intel

Historical patterns:

1. Import completed seasons from `src/data/draftHistoryStore.json`.
2. Exclude Keeper Designations, the locally selected user's Team, and constrained 2024-2025 IDP selections.
3. Derive league-wide and Team-level roster construction, timing, opening-round, and NFL-team affinity patterns.
4. Label signals from fewer than three applicable drafts as emerging.
5. Sort by fantasy relevance before confidence: RB/WR, IDP, QB/TE, NFL-team affinity, then K/DEF.

Keeper-Adjusted ADP:

1. Import the timestamped Fantasy Footballers UDK ADP Comparison CSV and convert its 12-Team `Avg` round-pick values to overall picks.
2. Refresh the current canonical Sleeper draft through the same normalization used by History.
3. Resolve UDK names to Sleeper player IDs by normalized name and position, using NFL Team only to disambiguate.
4. Remove Keeper Designations from the player pool, mark their exact picks occupied, and map each available player's compressed rank onto the open slots.
5. Reuse the browser-local Team selection to show that Team's remaining open standard-snake picks.
6. Load one canonical Sleeper draft snapshot with the view. After the user presses "Draft started," refresh every 15 seconds while the draft is incomplete and the view is visible. Track non-keeper selections and retain a compact table refresh control for immediate checks.

The pure calculator in `draftIntel/keeperAdjustedAdp.ts` has no Sleeper or CSV dependency. Baseline ADP and Keeper-Adjusted ADP are displayed separately. Rows beyond the finite draftboard remain outside the board instead of being capped or extrapolated. The draft tracker derives progress, latest and next picks, drafted player IDs, and the selected Team's remaining picks from the live normalized season. Drafted rows are hidden by default and remain available through the "Hide drafted" toggle. K, Team Defense, and individual defenders selected in the chosen mocks join the table as mock-only rows; DL, LB, and DB share the IDP filter, and no UDK or keeper-adjusted value is fabricated for them. Position filters use independent toggle buttons, with an empty selection represented by All positions.

Observed mock drafts:

1. Seed the "Mock Drafts to include" field with the exact 10-ID post-lock league-mock batch from `src/data/postKeeperMockDraftSource.ts`.
2. Accept pasted Sleeper draft URLs or bare IDs, preserve entry order, ignore duplicates, and fetch public draft metadata and picks for only that exact set. Sleeper's draftboards list uses authenticated GraphQL and is not available to this tool.
3. Enable only drafts whose `league_mock` metadata, league, creator, timestamp, Team count, rounds, user slot, full pick count, and complete keeper set match the current board.
4. Auto-select compatible batch drafts while preserving manual selection; show incompatible drafts with validation reasons.
5. Keep Observed Mock ADP separate and show mean, median, range, observation count, and availability at each selected Team open pick.

IDP Draft Plan:

1. Import the dated public FantasyPros Tier 1 and Tier 2 IDP target pool from `src/data/idpTierSource.ts`; expert tiers remain categorical.
2. Refresh Sleeper's publicly reachable but undocumented season projection feed ordered by `adp_idp_1qb`; show a warning and retain mock timing if it fails.
3. Reuse the exact selected compatible post-lock mock samples and the selected Team's remaining open picks, excluding IDPs already selected in the live draft.
4. Prefer big-play EDGE candidates within a tier, then the cheapest responsible window. The responsible pick is the latest open pick with at least 70 percent mock availability.
5. Show up to two viable Tier 1 primary targets and two collapsed Tier 2 fallbacks. Draft one; a player selected in fewer than half of the mocks is a streaming option.

The pure analyzer in `draftIntel/mockDraftAnalyzer.ts` has no Sleeper dependency. Availability includes players selected exactly at the target pick and undrafted players. A draft shorter than the target pick does not enter that target's denominator.

The pure builder in `draftIntel/idpDraftPlan.ts` has no network dependency. Do not average IDP Tier, UDK rank, Sleeper ADP, or Observed Mock ADP into one value. IDP Tier answers who; Sleeper and mock timing answer when.

The Keeper-Adjusted ADP table keeps Player, Baseline, Adjusted, ADP Shift, Observed Mock ADP, and Mock Detail in the scan row. Baseline, Adjusted, mock mean, median, and range use `round.pick` notation. The range uses "to" between endpoints so it is not mistaken for decimal subtraction. Live Draft Selections add an actual-pick badge when drafted rows are shown. Expanding an offensive UDK player reveals overall ADP values, pool rank, keepers ahead, mocks sampled, and availability at each remaining open pick. Expanding a mock-only specialist identifies the selected mocks as its market source and shows the same mock availability evidence.

The build gate includes the route and navigation for `vite serve`, a Vercel custom `staging` target, the dedicated staging project hostname, or a `release/**` preview used by the staging alias. The runtime gate accepts localhost variants and `grundle-ball-staging.vercel.app` only. The public production build excludes the route and its private data sources. This is a deployment visibility boundary, while Vercel Deployment Protection controls staging access. IDP evidence begins with completed 2026 drafts, after Sleeper's 1QB IDP ADP became usable. Rookie patterns remain unavailable until the stored archive records rookie status.

To refresh the UDK source, add a newly exported CSV under `src/data/adp/` with a `YYYY-MM-DD_HH-mm-ss_TZ` timestamp in its filename, update `src/data/udkAdpSource.ts`, and run the UDK parser, Keeper-Adjusted ADP, typecheck, and production-boundary validations. Do not replace the UDK `Avg` values with Sleeper player search rank.

For an ad hoc sample, paste Sleeper draft URLs or bare IDs into "Mock Drafts to include" and select "Load and validate." To replace the checked-in default batch, update `src/data/postKeeperMockDraftSource.ts` with the exact draft IDs, keeper-lock cutoff, and batch completion time. Validate every ID through Sleeper's public draft and pick endpoints before committing; invalid entries, pre-lock drafts, generic mocks, wrong leagues or creators, incomplete boards, and keeper-set mismatches must fail visibly.

### Grundle Bowl Beta

1. Fetch the league, users, and rosters and compute internal teams/seeds (the league's own seeding).
2. Start from a cloned `BRACKET_TEMPLATE`.
3. `assignSeedsToBracketSlots()` populates initial positions.
4. Live mode converts Sleeper playoff results with `toBracketGameOutcomes()` and applies them through `applyGameOutcomesToBracket()` plus `ROUTING_RULES`.
5. `Bracket` renders the Champ, Keeper, and Toilet boards.

`BRACKET_TEMPLATE` contains 18 slots across the three boards. Never mutate the exported template.

The Beta Standings view renders `StandingsPage` itself, so its data, seeding, and columns cannot drift from Standings, and splits the simulation into the proposal's starting spots with `GRUNDLE_BOWL_OUTLOOK_SEGMENTS` (Champ Bye 1-2, Champ Round 1 3-5, 6th Seed, Toilet Round 1 7-10, Toilet Bye 11-12). A unit test ties those bands to the template, so changing where seeds start means updating both.

### Polls

1. `api/polls.ts` (a Vercel function at the repository root) loads and validates `src/content/polls.json`, and gives each poll a status: open from `opensAt` until every team has voted or `closesAt` arrives, whichever comes first.
2. `src/api/polls.ts` fetches the list or one poll from `/api/polls`. Votes are anonymous: the function returns only how many teams have voted and, once results are visible, the total for each answer, never which team voted or how.
3. `PollPage` loads the poll and the league's teams from Sleeper. A manager picks their team, answers, and posts the ballot; the latest ballot per team counts. `polls/deviceVote.ts` keeps the vote in that browser's `localStorage`, so its voter can see and change it there.
4. `polls/tally.ts` turns the totals into results: yes-no questions under constitution section 14 (thresholds out of the poll's `teamCount`, "I'm with the majority") and choice questions by option.

`npm run dev` serves `/api/polls` through `scripts/pollsDevApi.ts`, storing ballots in the gitignored `.polls-dev/`. See [docs/polls.md](../docs/polls.md).

## Beta bracket layout and routing

`BracketGrid` combines CSS Grid for equal-width round columns with Flexbox inside each column. It:

- Renders real slots, ghost/spacer cards, and masked BYE views.
- Derives visible winner connector curves from `ROUTING_RULES`.
- Supports manual connectors for layout-only items such as BYE cards.
- Recomputes SVG Bezier paths with `ResizeObserver`, `requestAnimationFrame`, window resize, and mode changes.

The connector renderer does not consistently show loser or cross-board movement; that gap is documented in `ROADMAP.md`.

`BracketTile` owns card presentation only:

- Mobile and desktop typography/layout.
- Score and reward modes.
- Team highlighting.
- BYE/TBD placeholders.
- Reward/destination copy derived from slot and route metadata.

`Bracket` takes the Score/Reward `BracketModeToggle` as `controls`. It sits on the Champ Bowl heading's line in a zero-height sticky row, so it pins below the site header over all three boards without moving them (`tests/e2e/grundle-bowl.spec.ts`).

`ChampBracket`, `KeeperBracket`, and `ToiletBracket` declare column titles, subtitles, item order, Flexbox justification classes, ghost content, and height classes. Keep layout in these declarations rather than embedding API or seeding logic in presentation components.

Example of the current column interface:

```typescript
const columns: BracketLayoutColumn[] = [
  {
    title: 'Round 1',
    subtitle: 'Week 15',
    itemsContainerClassName: 'justify-between',
    items: [
      { id: 'game-1', slotId: 'champ_r1_g1' },
      {
        id: 'bye-1',
        slotId: 'champ_r2_g1',
        maskOppIndex: 1,
        titleOverride: 'BYE',
        connectorToSlotId: 'champ_r2_g1',
      },
    ],
  },
];
```

The old `topPct`, `centerOnPct`, and `heightScale` layout properties do not exist in the current interface.

## Common implementation patterns

### Fetch Sleeper data

Use relative imports; no `@/` path alias is configured:

```typescript
import {
  getLeagueRosters,
  getLeagueUsers,
  getLosersBracket,
  getWinnersBracket,
} from '../api/sleeper';
```

Keep public response types in `api/sleeper.ts`, transformations in `utils/` or `sleeperBracket/`, and rendering concerns in components/pages.

### Modify the Grundle Bowl Beta structure

1. Add or change a typed `BracketSlotId` in `bracket/types.ts`.
2. Update `BRACKET_TEMPLATE` in `bracket/template.ts`.
3. Update `ROUTING_RULES` if advancement changes.
4. Update the relevant Champ/Keeper/Toilet column declaration.
5. Update seed, state/routing, grid/tile, and page tests as applicable.
6. Keep the feature labeled Beta and do not imply the league adopted its rules.

### Add a poll

1. Add the poll to `src/content/polls.json` following the schema in [docs/polls.md](../docs/polls.md); dates need a UTC offset.
2. Run `npm run test -w backend`, which validates the checked-in file.
3. Check it with `npm run dev` at `/polls`. Local test votes stay in `.polls-dev/`.
4. Once voting starts, change only wording; never a poll, question, or option id.

### Modify the official playoff view

Treat Sleeper bracket nodes as the source of truth. Changes normally belong in:

- `api/sleeper.ts` for the raw response shape.
- `sleeperBracket/resolveBracket.ts` for generic resolution/labels.
- `components/sleeperBracket/SleeperBracketBoard.tsx` for rendering.
- `pages/PlayoffsPage.tsx` for fetch/loading/error/empty orchestration.

Do not encode the Beta bracket's custom destinations into this path.

### Edit the constitution

- Edit `src/content/constitution.md`; it is the current rules source of truth and is PR-reviewed.
- Keep implementation details out of the constitution.
- Update parser/content/page tests when changing supported Markdown structures or anchors.
- `KeeperAdpCalculator` is inserted immediately after the bold `Undrafted players.` rule label; its 12-team, 16-round calculation lives in `utils/keeperAdp.ts`.
- The current review-draft PDF is `public/docs/Grundle_League_Constitution_2026_REVIEW_DRAFT_v2.pdf`; root `docs/` holds the archival copies.

### Style UI

- Prefer DaisyUI components and Tailwind Grid/Flex utilities over new custom chrome.
- Preserve dense information and responsive behavior.
- Use hard positioning only when the bracket connector/anchor geometry genuinely requires it.
- The current selectable themes are Cupcake, Retro, Dim, and Dracula; `ThemeSelector.tsx` owns persistence.
- The main mobile/desktop switch is Tailwind's `md:` breakpoint (768px).
- The site header (`App.tsx`) is sticky and publishes its height as `--site-header-height`. Anything else pinned to the top of the page (the Standings header copy, the draftboard header, the constitution contents) uses `top-(--site-header-height)` or a `calc()` on it, so nothing slides under the header.
- `html` has `scroll-padding-top` of the header height plus `--pinned-table-header-height`, which `StickyTableHeader` sets while its copy shows. Keyboard focus and anchor jumps therefore land clear of both. Anchor targets add only their own gap, such as `scroll-mt-4`, and never the header height again.
- Because the header's links can be clicked from deep in a page, `App.tsx` scrolls to the top on each forward navigation. It skips Back/Forward (left to the browser) and links with a `#hash`. `tests/e2e/pinned-header.spec.ts` covers the scroll reset, anchors and focus.

## Testing

The current suite includes:

- Unit tests for bracket seeding, transforms, official bracket resolution, stored history, player status, insights, and constitution parsing.
- Component tests for Beta bracket grid/tiles and matchup cards.
- Page integration tests for Standings, Matchups, official Playoffs, both Beta views, Constitution, and Polls, including representative loading/error paths.
- Poll counting unit tests, and backend tests for the polls function's validation, voting window, and storage.
- History page integration tests for season switching, draftboard keeper markers, current Team designation cards, and the keeper ledger.
- Keeper-Adjusted ADP unit tests for deterministic board mapping plus UDK ingestion and Draft Intel component coverage.
- App routing/navigation tests and Playwright desktop/mobile smoke, preseason standings, matchup, and theme flows.
- A Playwright production-boundary project that builds and serves the public app, then verifies Draft Intel is absent.

Use MSW/fixtures for deterministic Jest coverage. Playwright's deployment smoke intentionally checks a live environment, while its dedicated Matchups flow uses route fixtures. Root `TESTING.md` is the authoritative command/CI/gap guide.

## Configuration and backend notes

- `src/config/league.ts` exports the confirmed 2026 league ID (`1385053148233621511`) for every frontend page and the Playwright Matchups test, plus Weeks 15-17 for the Beta playoff pages.
- `backend/scripts/updateMatchupHistory.ts` imports that same `LEAGUE_ID` as its default and retains `--league=<id>` as an explicit override.
- `backend/scripts/updateDraftHistory.ts` follows the linked league chain from that same default and rewrites the canonical draft archive.
- `VITE_LEAGUE_ID` is not supported. If league selection becomes environment-configurable, design the Vite and Node configuration boundary together rather than creating two independent defaults.
- The browser imports the checked-in JSON matchup history and filters it by the active Sleeper league ID and season.
- The browser imports checked-in canonical draft history and overlays the active season with live Sleeper data.
- The backend script resolves the selected league's season and defaults to replacing that scoped week in the JSON file.
- `MATCHUP_STORE=sqlite` selects an optional local SQLite store for the maintenance script; it does not change frontend reads.
- Hosted persistence, scheduling, and runtime API decisions live in `backend/TODO.md`.

## Current work tracking

- Root `ROADMAP.md`: release verification, configuration, Beta polish, and future matchup features.
- Root `ROADMAP.md`: coordinated ESLint/Jest/Vite/TypeScript major-version migrations and their full validation gate.
- Root `TESTING.md`: verified coverage and test-infrastructure gaps.
- `TODO.md`: frontend configuration and optional style cleanup.
- `../backend/TODO.md`: hosted history-store and automation work.
