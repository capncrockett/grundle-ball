# Architecture Overview

Grundle Ball is a client-rendered React application with a small set of Node maintenance scripts. Its only server-side code is one Vercel function, `api/polls.ts`, which records league poll votes in a private Vercel Blob store. Every other page reads public APIs or checked-in data from the browser.

## Runtime application

- `frontend/` contains the React 19 + Vite + TypeScript single-page application.
- React Router owns client-side routes. Vercel rewrites requests to `index.html` except `/docs/` (static constitution files) and `/api/` (the polls function).
- Pages use React hooks and local component state. No global state library is installed.
- DaisyUI/Tailwind provide the component and layout system.
- Vite injects the deployment branch and environment into the footer at build time; the footer also links to the public repository.

## Routes and feature boundaries

- `/standings` is the default route and combines live Sleeper standings data with the checked-in matchup-history snapshot for selected insights.
- `/playoffs` renders Sleeper's official `winners_bracket` and `losers_bracket` responses directly. `sleeperBracket/resolveBracket.ts` resolves participants and placement labels without applying house routing.
- `/matchups` combines Sleeper league/matchup/player data with ESPN NFL game status to show scores and finished-starter counts.
- `/history` renders canonical annual draftboards and Team-specific keeper history. Completed seasons come from a checked-in snapshot; the active season is refreshed from Sleeper in the browser.
- `/local/draft-intel` is available in local development and protected staging. It combines completed-draft patterns, Keeper-Adjusted ADP, selected mock observations, and IDP timing, and is removed from public production builds.
- `/constitution` renders `frontend/src/content/constitution.md`; the review-draft PDF is served as a static file.
- `/polls` and `/polls/:pollId` list league polls and take votes. Polls are checked in at `frontend/src/content/polls.json`; ballots go through `/api/polls`.
- `/beta/grundle-bowl/*` contains the custom Champ Bowl / Keeper Bowl / Toilet Bowl proposal, with Standings, If Today, and Live views. This Beta feature has its own immutable bracket template and routing engine and must not be confused with the official playoff route.

## Data flows

### Standings

```text
Sleeper league + users + rosters
  -> mergeRostersAndUsersToTeams()
  -> computeSeeds()
  -> standings and playoff-race insights
  + checked-in matchupHistoryStore.json for latest stored margins
```

Stored-history rows carry league and season identity. Standings filters the checked-in snapshot to the league and season returned by Sleeper, so the scoped 2025 rows cannot influence 2026 stat-correction insight.

### Matchups

```text
Sleeper NFL state + players + users + rosters + weekly matchups
  + ESPN weekly scoreboard
  -> pairMatchups()
  -> buildLiveMatchData()
  -> MatchupCard
```

Sleeper scores remain visible when optional ESPN or player metadata requests fail. A warning explains why completion counts are unavailable, and stale requests cannot replace the selected week's results.

### Official playoffs

```text
Sleeper users + rosters + winners_bracket + losers_bracket
  -> resolveBracketMatchups()
  -> SleeperBracketBoard
```

### Draft and keeper history

```text
checked-in draftHistoryStore.json
  + active Sleeper league + canonical draft + picks + users + rosters
  -> buildDraftHistorySeason()
  -> DraftBoard and KeeperHistory
```

The season chain follows `previous_league_id`, while each season uses the league record's `draft_id`. This excludes abandoned or setup-only Sleeper draftboards. Keeper ledger identity is `(rosterId, playerId)` across seasons because keeper history belongs to the persistent Team rather than the current Manager.

### Restricted Draft Intel

```text
completed draftHistoryStore.json
  -> buildDraftIntelReport()
  -> League and Team pattern views

timestamped Fantasy Footballers UDK ADP CSV
  + Sleeper all-player identities
  + live canonical draft Keeper Designations and exact pick numbers
  -> parseUdkAdpCsv() and resolveUdkAdpPlayers()
  -> calculateKeeperAdjustedAdp()
  -> available-player table and the selected Team's open picks

live canonical draft status and standard Draft Selections
  -> load once, then refresh on demand or every 15 seconds after Draft started
  -> buildDraftTrackerSnapshot()
  -> progress, latest pick, next pick, remaining Team picks, and drafted-row visibility

"Mock Drafts to include" URLs or IDs, seeded by postKeeperMockDraftSource.ts
  + selected Team owner ID
  + live canonical Keeper Designations
  + Sleeper player identities for selected K, DEF, and IDP picks
  -> public Sleeper metadata and picks for each exact draft ID
  -> league-mock, post-lock, creator, board, draft-slot, and Keeper Designation checks
  -> analyzeMockDrafts()
  -> Observed Mock ADP, specialist table rows, and availability at the Team's open picks

dated FantasyPros IDP Tier 1 and Tier 2 source
  + live Sleeper adp_idp_1qb market
  + the same selected post-lock mock samples
  + the selected Team's open picks
  -> buildIdpDraftPlan()
  -> up to two Tier 1 targets and two collapsed Tier 2 fallbacks
```

The Keeper-Adjusted ADP engine accepts normalized player, keeper, and draft inputs. It does not fetch Sleeper or parse the UDK CSV. `MockDraftAnalyzer`, the draft tracker, and the IDP plan builder are also source-independent. Baseline ADP, Keeper-Adjusted ADP, Observed Mock ADP, IDP Tier, and Sleeper IDP ADP remain separate values. The UI presents the scan-level offensive draft positions in `round.pick` notation and moves overall ADP, pool, sample, and per-pick availability data into an expandable player detail row. The compact IDP Plan keeps expert tiers categorical and uses market timing only to select inexpensive big-play targets and identify the Team's last responsible open pick.

Sleeper's public user-drafts endpoint does not list league-specific mocks. Its draftboards page uses an authenticated query, so Draft Intel does not attempt automatic discovery or handle Sleeper credentials. Instead, the checked-in source seeds the exact approved post-lock batch, and the input field accepts replacement Sleeper draft URLs or bare IDs. Input is deduplicated in entry order before the adapter fetches only that exact set. The adapter permits selection only when league-mock metadata, creator, timestamp, draft size, snake type, user draft slot, completed pick count, and the complete current keeper set match exactly. Incompatible drafts stay visible with reasons.

Vite includes Draft Intel for local development and approved staging builds. The runtime allowlist accepts localhost variants and the exact protected staging hostname. The public production build does not include the route, navigation, UDK source, or IDP planning source. The hostname allowlist is a visibility boundary; Vercel Deployment Protection remains the staging access-control layer.

### Grundle Bowl Beta

```text
Sleeper data
  -> internal Team models and seeds
  -> BRACKET_TEMPLATE clone
  -> optional game outcomes through ROUTING_RULES
  -> Champ / Keeper / Toilet bracket components
```

`BRACKET_TEMPLATE` is immutable input. Callers clone and populate slots rather than mutating the shared template.

### Polls

```text
frontend/src/content/polls.json (checked in, validated)
  -> api/polls.ts: status by server clock, ballot validation
  -> private Vercel Blob store: one file per submission
  -> GET /api/polls?id=: each team's latest ballot (answers once closed)
  -> polls/tally.ts: constitution section 14 thresholds and "I'm with the majority"
```

The browser never reads Blob directly. Teams are chosen on the honor system, and votes are anonymous to the league: the function reports only how many teams have voted and the answer totals. Each private ballot file also keeps the voter's IP address for the Commissioner's audit. Ballots on non-production deployments are stored under `preview/`. Locally, Vite serves the same handler with a gitignored `.polls-dev/` file store. Details are in [polls.md](polls.md).

## Maintenance tooling and stored history

- `backend/scripts/updateMatchupHistory.ts` is a CLI that fetches selected Sleeper weeks.
- `backend/scripts/updateDraftHistory.ts` follows the linked Sleeper league seasons and rewrites the checked-in canonical draft archive.
- `backend/matchupHistoryStore.ts` provides a `MatchupHistoryStore` interface with a checked-in JSON implementation (default) and an optional local `better-sqlite3` implementation. Both schemas include league/season identity.
- The deployed frontend imports `frontend/src/data/matchupHistoryStore.json`; it does not query SQLite or a backend service.
- The deployed frontend imports `frontend/src/data/draftHistoryStore.json` and overlays the active draft with a live browser fetch.
- The timestamped UDK CSV is bundled only with approved Draft Intel builds. It is not a runtime service or a public production dependency.
- Hosted storage, scheduling, and any future API boundary are intentionally deferred in `backend/TODO.md`.

## External boundaries

- Sleeper public APIs provide league, roster, user, matchup, draft, draft-pick, player, NFL-state, and playoff-bracket data.
- ESPN's public NFL scoreboard endpoint provides game completion status for the Matchups page.
- The Fantasy Footballers UDK CSV provides the local Baseline ADP snapshot. Sleeper supplies canonical player IDs and current Keeper Designations, not the ADP values used by this calculation.
- Vercel Blob stores poll ballots. The polls function signs in with the project's OIDC token; the browser never holds a storage credential.
- No browser flow requires a private application API key.

## Configuration boundary

`frontend/src/config/league.ts` is the current source for the confirmed 2026 league ID. Every frontend page and the Playwright Matchups test import it, and the Node history updater imports the same value as its default while allowing a `--league` override. This cross-workspace import avoids duplicated IDs today. If configuration later moves to environment variables or a neutral shared package, the browser build and Node CLI must be designed and validated together; that future decision is tracked in `frontend/TODO.md`.
