# League Polls

`/polls` is where the league votes on anything decided outside Sleeper: rule proposals, schedule questions, and other league business that used to go through Google Forms or Sleeper polls.

## How voting works

- A manager opens a poll, picks their team from the league's Sleeper teams, answers every question, and submits. The browser remembers the team for the next poll.
- Teams are picked on trust; there is no sign-in. In exchange, the poll page lists every team that has voted, with the time of its latest vote and how many times it changed, so a vote cast under the wrong team stands out.
- A team can vote again until the poll closes. Its latest ballot counts. Every earlier ballot stays in storage, so the record of who voted what, and when, is never overwritten.
- While a poll is open, the page shows who has voted and who it is waiting on, but not how anyone voted. Once it closes, it shows each team's answers and the result. A poll can set `resultsWhileOpen` to show answers as they come in, as a Sleeper poll does.
- The polls function decides whether a poll is open by its own clock, so a ballot sent before `opensAt` or after `closesAt` is refused.
- A poll can leave out `closesAt` and stay open until every team has voted. It then needs `teamCount`. The moment the last team casts its first ballot, the poll closes and its results show; a team can change its vote only until then. This suits a vote that should wait for everyone, since section 14 expects all 12 teams to vote.

## Counting

Yes-no questions follow constitution section 14:

- One vote per team, counted against every team in the league, because there are no true abstentions. A team that does not vote counts as not voting yes.
- `threshold` sets the yes votes needed out of all teams: `majority` (7 of 12), `three-quarters` (9 of 12), or `unanimous` (12 of 12). Which threshold applies to a proposal is the Commissioner's call under section 14 (offseason change, in-season change to an existing rule, or in-season addition).
- `withMajority: true` offers "I'm with the majority". Those votes join whichever of Yes or No has more explicit votes. On an explicit tie they count for neither side, so a proposal to change a rule fails.
- Results read like the constitution's vote history, for example "Failed: 8-4 effective tally; 9 required".

Choice questions list how many teams picked each option, and which teams, and mark the option with the most votes (several on a tie). The constitution leaves multi-option proposals to the Commissioner's chosen process, so the page does not declare a winner beyond that count.

The counting code is `frontend/src/polls/tally.ts`.

## Adding a poll

Polls are checked in, so each one goes through a pull request like a constitution edit. Add an object to the list in `frontend/src/content/polls.json`:

```json
{
  "id": "keeper-bowl-2027",
  "title": "Keeper Bowl proposal, take two",
  "description": "The 2026 vote fell one short.\n\nThis vote decides 2027.",
  "opensAt": "2026-12-06T09:00:00-08:00",
  "closesAt": "2026-12-13T21:00:00-08:00",
  "questions": [
    {
      "id": "adopt",
      "type": "yes-no",
      "prompt": "Adopt the Keeper Bowl bracket for 2027?",
      "threshold": "three-quarters",
      "withMajority": true
    },
    {
      "id": "draft-weekend",
      "type": "choice",
      "prompt": "Which draft weekends work for you?",
      "options": [
        { "id": "aug-22", "label": "August 22" },
        { "id": "aug-29", "label": "August 29" }
      ],
      "maxChoices": 2
    }
  ]
}
```

| Field                   | Rules                                                                                                                                                                |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                    | Lowercase words joined by dashes, unique across polls. It is the page address (`/polls/<id>`) and the storage folder; never reuse or rename one after voting starts. |
| `title`                 | Required.                                                                                                                                                            |
| `description`           | Optional plain text. A blank line (`\n\n`) starts a new paragraph.                                                                                                   |
| `opensAt`               | ISO 8601 with a UTC offset, such as `-08:00` for Pacific standard time.                                                                                              |
| `closesAt`              | Optional, same format, later than `opensAt`. Omit it to keep the poll open until every team has voted.                                                               |
| `teamCount`             | Teams in the league; required without `closesAt`. Sleeper numbers rosters 1 to this count, so ballots for any other roster are refused.                              |
| `resultsWhileOpen`      | Optional. `true` shows how teams voted while the poll is open.                                                                                                       |
| `questions`             | At least one. Question ids are unique within the poll. Every question must be answered.                                                                              |
| yes-no `threshold`      | `majority`, `three-quarters`, or `unanimous`.                                                                                                                        |
| yes-no `withMajority`   | Optional. `true` offers "I'm with the majority".                                                                                                                     |
| choice `options`        | At least two, each with a unique `id` and a `label`.                                                                                                                 |
| choice `maxChoices`     | Optional, from 1 (the default: pick one) to the number of options.                                                                                                   |
| `detail` (any question) | Optional text shown under the prompt.                                                                                                                                |

Unknown fields are rejected, so a typo such as `closeAt` fails instead of being ignored. `npm run test -w backend` validates the checked-in file, and the function validates it again when it loads; a broken file makes `/api/polls` return an error instead of taking votes.

Once teams have voted, do not change a poll's questions or option ids. A ballot keeps the ids it was cast with, and the count ignores ones that no longer exist. Fix wording in `prompt`, `detail`, or `label` only.

## Where votes live

Votes are stored in the project's private Vercel Blob store (`grundle-ball-blob`). Each submission is its own JSON file:

```text
polls/<poll id>/<roster id>/<epoch ms>-<random suffix>.json
{ "pollId": "...", "rosterId": 7, "votedAt": "2026-12-08T20:00:00.000Z", "answers": { "adopt": ["yes"] } }
```

One store serves every Vercel environment it is connected to, so every deployment other than production writes under `preview/polls/...` instead. Test a release branch's preview freely; its ballots never mix with real ones.

To audit a poll, open the Vercel project, then Storage, then the Blob store, and browse `polls/<poll id>/`. Every ballot a team ever submitted is there, in time order by file name. Deleting files there removes votes, so only do it for test data.

## The polls function

`api/polls.ts` is a Vercel function, the site's only server-side code. `vercel.json` keeps `/api/` out of the single-page-app rewrite and bundles `polls.json` with the function. Its `@vercel/blob` dependency is declared in `frontend/package.json`, not the root, because Vercel's build installs only the frontend workspace (see [deployment.md](deployment.md)).

| Request                  | Response                                                                                                                                                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/polls`         | Every poll with its `status` (`upcoming`, `open`, `closed`), `closedAt` once closed (its `closesAt`, or when the last team voted), and the roster ids that have voted.                                                       |
| `GET /api/polls?id=<id>` | One poll, `resultsVisible`, and each team's latest ballot: `rosterId`, `votedAt`, `changes`, and `answers` only when results are visible.                                                                                    |
| `POST /api/polls`        | Body `{ pollId, rosterId, answers }`, where `answers` maps each question id to chosen ids (`yes`, `no`, `with-majority`, or option ids). Returns 201 `{ votedAt }`, or an `{ error }` with 400, 404, 409 (not open), or 413. |

Responses are never cached. On Vercel the function signs in to Blob with the project's OIDC token and `BLOB_STORE_ID`, both provided by connecting the store to the project; no long-lived Blob token is stored.

## Local development

`npm run dev` serves `/api/polls` from the same handler (`frontend/scripts/pollsDevApi.ts`). Ballots go to the repository's gitignored `.polls-dev/` folder instead of Blob, and `polls.json` is re-read on every request, so a new poll shows up without a restart. Delete `.polls-dev/` to start over.

## Tests

- `backend/pollsApi.test.ts`: poll validation, ballot checks, open and close times, the latest-ballot rule, hidden answers, the Blob store's paths and preview namespace, and the checked-in `polls.json`.
- `frontend/src/polls/tally.test.ts`: thresholds, "I'm with the majority", ties, and choice counts.
- `frontend/src/pages/PollsPage.integration.test.tsx` and `PollPage.integration.test.tsx`: the list, voting, turnout, refusals, and results.
- `frontend/tests/e2e/polls.spec.ts`: voting from the header on desktop and iPhone, and a closed poll's results.

All test polls and ballots are SYNTHETIC (`frontend/src/test/fixtures/polls.ts`).
