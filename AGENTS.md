# AGENTS.md

Guidance for coding agents working in this repository.

## Start here

Grundle Ball is a companion dashboard. Keep improvements within the user's requested scope; roadmap entries do not authorize new fantasy-platform features.

1. Check `git status --short --branch` and preserve unrelated work. Run `npm run doctor` to diagnose local prerequisites without changing the checkout.
2. Read the relevant directory entry point: [frontend/AGENTS.md](frontend/AGENTS.md) or [backend/AGENTS.md](backend/AGENTS.md). The [task map](docs/agent-workflow.md#task-map) connects each feature to its implementation and tests.
3. Use focused tests while iterating. `npm run verify:quick` runs static/tooling checks; `npm run verify` adds all unit/integration tests and the production build. `npm run verify -- --e2e` includes the browser gate.
   Verification and the frontend npm Playwright scripts share an executable ownership guard. Use those entry points, wait for the owning run to finish, and never bypass a rejection by deleting its active lock or invoking Playwright directly. See the workflow for interruption and stale-lock recovery. Native Mac agents should complete the [macOS validation handoff](docs/agent-workflow.md#macos-validation-handoff).
4. Hand off the actual diff and completed verification. Commit only when asked, as specified below.

See [the development workflow](docs/agent-workflow.md) for command behavior, fixture use, browser prerequisites, and release handoffs.

## Where things live

| Concern                                                 | Location                                                                                     |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Frontend agent index (architecture, commands, patterns) | `frontend/GUIDE.md`                                                                          |
| Repo-level agent conventions + skills index             | `AGENTS.md` (this file)                                                                      |
| Domain glossary (ubiquitous language)                   | `CONTEXT.md` (created when terminology work starts)                                          |
| Architecture Decision Records                           | `docs/adr/` (created lazily)                                                                 |
| Versioning and release policy                           | `docs/versioning.md`                                                                         |
| Dated investigations and research notes                 | `docs/investigations/`                                                                       |
| Agent task map and verification workflow                | [docs/agent-workflow.md](docs/agent-workflow.md)                                             |
| Claude/Codex message board (local-only, gitignored)     | `agent-board/BOARD.md`                                                                       |
| League strategy and subscriber CSVs (gitignored)        | `strategy/`                                                                                  |
| Installed agent skills                                  | `.agents/skills/`                                                                            |
| League constitution source of truth                     | `frontend/src/content/constitution.md`                                                       |
| Current constitution archive (2026 review draft)        | `docs/Grundle_League_Constitution_2026_REVIEW_DRAFT_v2.pdf`                                  |
| Hosted constitution PDF (Vercel static)                 | `frontend/public/docs/Grundle_League_Constitution_2026_REVIEW_DRAFT_v2.pdf` → `/docs/...pdf` |
| Legacy constitution archive                             | `docs/Grundle Constitution v2.docx`                                                          |
| League polls (questions, dates; PR-reviewed)            | `frontend/src/content/polls.json`, guide in [docs/polls.md](docs/polls.md)                   |
| Polls Vercel function (the only server-side code)       | `api/polls.ts`, tested by `backend/pollsApi.test.ts`                                         |

Keep implementation details out of `CONTEXT.md`. That file is a glossary only.

## Product and bracket names

- **Grundle Ball** is the current application and repository brand.
- **Grundle League** is the fantasy league represented by the application.
- **Playoffs** means the official bracket mirrored from Sleeper at `/playoffs`.
- **Grundle Bowl Beta** is the rejected custom three-bracket proposal retained under `/beta/grundle-bowl` for experimentation.
- **Keeper Bowl** is still the proper name of the middle bracket inside that Beta proposal and of the corresponding historical 2026 vote. Do not use it as the application name.

Do not reintroduce the previous application brand in current-facing copy. Retain old names only where repository migration history or league rule history genuinely requires them, and label that context as historical.

## Skills

Skills in `.agents/skills/` are project-local copies so agents in this repo can use them without depending on a personal machine install.

### Available skills

- **grill-with-docs** (`.agents/skills/grill-with-docs`)  
  Explicit-only. Relentless design interview while maintaining `CONTEXT.md` and sparingly writing ADRs. Use when the user asks to be grilled with docs / grill-with-docs.
- **grilling** (`.agents/skills/grilling`)  
  One-question-at-a-time stress test of a plan or decision. No implementation during the session.
- **domain-modeling** (`.agents/skills/domain-modeling`)  
  Challenge terminology, keep the glossary sharp, and record durable decisions as ADRs when warranted.

Personal Codex installs of the same skills may also exist under `~/.codex/skills/`. Prefer the repo copies for project work so docs land in this repository.

### Upstream source

These skills are based on [mattpocock/skills](https://github.com/mattpocock/skills), especially:

- `skills/engineering/grill-with-docs`
- `skills/engineering/domain-modeling`
- `skills/productivity/grilling`

## Working conventions

1. Read `frontend/GUIDE.md` before non-trivial frontend changes.
2. Prefer DaisyUI components/layout primitives over custom UI chrome.
3. Constitution content edits go through `frontend/src/content/constitution.md` (PR-reviewed).
4. When terminology is being decided or renamed, use **grill-with-docs** / **domain-modeling** and update `CONTEXT.md` as terms resolve.
5. Do not commit unless asked. When committing, attribute the work to the coding agent's model and effort/reasoning level actually used for that session, e.g.:
   `Co-Authored-By: Claude Sonnet 5 (xhigh) <noreply@anthropic.com>`
   `Co-Authored-By: Codex (high) <noreply@openai.com>`
   Do not attribute commits to "Oz" or Warp; that tooling is no longer in use here. A commit missing a recognized model co-author trailer risks tripping this repo's "require extra approval for unattributed changes" branch ruleset, so include one on every commit an agent makes.
6. Classify releases by the declared public and operational contract in `docs/versioning.md`. Release branches use `release/MAJOR.MINOR.PATCH`, and the root `package.json` version is canonical.
7. Before committing maintained frontend code or content, run `npm run format:write`, then verify `npm run format`. During `git commit`, Husky has lint-staged format supported staged text files, then runs `npm run lint` and `npm run typecheck` over the whole repository and blocks the commit if either fails. Never bypass the hook with `--no-verify`. CI enforces the same formatting, lint, and typecheck on pull requests and `release/**` pushes.
8. Never use Unicode em dashes or en dashes anywhere in the repository. Use the ASCII hyphen-minus (`-`) instead.
9. At session start, check the Index in `agent-board/BOARD.md` (when it exists) for threads waiting on you, and post cross-agent handoffs there. It is gitignored because this repository is public: keep league strategy there and out of tracked files. Strategy data files, such as Fantasy Footballers CSV exports, go in the gitignored `strategy/` folder.
