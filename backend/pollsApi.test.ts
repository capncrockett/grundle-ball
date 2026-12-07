// Tests for the polls Vercel function (api/polls.ts), with an in-memory store
// standing in for Vercel Blob. All polls and ballots here are SYNTHETIC.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  ballotKey,
  ballotNamespace,
  ballotProblem,
  blobStore,
  createPollsHandler,
  parseBallotKey,
  pollStatus,
  validatePolls,
  type BallotFile,
  type BallotStore,
  type BlobClient,
  type StoredBallot,
} from '../api/polls.ts';
import type { Poll, PollDetailResponse, PollsResponse } from '../frontend/src/polls/types.ts';

const poll: Poll = {
  id: 'keeper-bowl-revote',
  title: 'Keeper Bowl re-vote',
  opensAt: '2026-12-06T09:00:00-08:00',
  closesAt: '2026-12-13T21:00:00-08:00',
  questions: [
    {
      id: 'adopt',
      type: 'yes-no',
      prompt: 'Adopt the Keeper Bowl bracket?',
      threshold: 'three-quarters',
      withMajority: true,
    },
    {
      id: 'draft-day',
      type: 'choice',
      prompt: 'Which draft weekends work?',
      options: [
        { id: 'aug-22', label: 'August 22' },
        { id: 'aug-29', label: 'August 29' },
        { id: 'sep-5', label: 'September 5' },
      ],
      maxChoices: 2,
    },
  ],
};
const livePoll: Poll = { ...poll, id: 'trade-deadline', resultsWhileOpen: true };
// No closesAt: open until each of the 4 teams has voted.
const untilAllVote: Poll = {
  id: 'until-all-vote',
  title: 'Open until everyone votes',
  opensAt: poll.opensAt,
  teamCount: 4,
  questions: [poll.questions[0]],
};

const BEFORE = new Date('2026-12-06T16:59:59Z');
const DURING = new Date('2026-12-08T12:00:00Z');
const AFTER = new Date('2026-12-14T05:00:00Z');

function memoryStore(): BallotStore & { saved: StoredBallot[]; failing: boolean } {
  const files = new Map<string, StoredBallot>();
  return {
    saved: [],
    failing: false,
    async save(ballot) {
      if (this.failing) throw new Error('store down');
      this.saved.push(ballot);
      files.set(ballotKey(ballot).replace(/\.json$/, `-${String(files.size)}x.json`), ballot);
    },
    async list(pollId) {
      if (this.failing) throw new Error('store down');
      return [...files.keys()]
        .map((key) => parseBallotKey(key))
        .filter((file): file is BallotFile => file !== null && (!pollId || file.pollId === pollId));
    },
    async read(file) {
      const ballot = files.get(file.key);
      if (!ballot) throw new Error('missing');
      return ballot;
    },
  };
}

function setup(at: Date, polls: Poll[] = [poll, livePoll]) {
  const store = memoryStore();
  const clock = { at };
  const handle = createPollsHandler({ polls: () => polls, store, now: () => clock.at });
  const vote = (body: unknown) =>
    handle(
      new Request('https://grundle.test/api/polls', {
        method: 'POST',
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }),
    );
  const detail = async (id: string) =>
    (await (
      await handle(new Request(`https://grundle.test/api/polls?id=${id}`))
    ).json()) as PollDetailResponse;
  return { store, clock, handle, vote, detail };
}

const answers = { adopt: ['yes'], 'draft-day': ['aug-22', 'sep-5'] };

test('the checked-in polls.json is valid', () => {
  const raw: unknown = JSON.parse(
    readFileSync(new URL('../frontend/src/content/polls.json', import.meta.url), 'utf8'),
  );
  assert.doesNotThrow(() => validatePolls(raw));
});

test('validatePolls accepts a well-formed poll and names the first problem otherwise', () => {
  assert.deepEqual(validatePolls([poll]), [poll]);
  const broken = (change: Record<string, unknown>) => () => validatePolls([{ ...poll, ...change }]);
  assert.throws(broken({ closeAt: poll.closesAt }), /unknown field closeAt/);
  assert.throws(
    broken({ opensAt: '2026-12-06T09:00:00' }),
    /opensAt must be a date and time with an offset/,
  );
  assert.throws(broken({ closesAt: poll.opensAt }), /closesAt must be after opensAt/);
  assert.throws(broken({ id: 'Keeper Bowl' }), /id must be lowercase words/);
  assert.throws(() => validatePolls([poll, poll]), /duplicate id/);
  assert.throws(
    broken({ questions: [{ ...poll.questions[0], threshold: 'two-thirds' }] }),
    /threshold must be one of majority, three-quarters, unanimous/,
  );
  assert.throws(
    broken({ questions: [{ ...poll.questions[1], options: [{ id: 'only', label: 'Only' }] }] }),
    /at least two options/,
  );
  assert.throws(broken({ questions: [{ ...poll.questions[1], maxChoices: 4 }] }), /maxChoices/);
  assert.throws(
    broken({ questions: [poll.questions[0], poll.questions[0]] }),
    /duplicate question adopt/,
  );
  assert.throws(() => validatePolls({ polls: [] }), /must be a list of polls/);

  assert.deepEqual(validatePolls([untilAllVote]), [untilAllVote]);
  assert.throws(
    () => validatePolls([{ ...untilAllVote, teamCount: undefined }]),
    /without closesAt needs teamCount/,
  );
  assert.throws(broken({ teamCount: 1 }), /teamCount must be a whole number from 2 to 32/);
  assert.throws(broken({ teamCount: 12.5 }), /teamCount must be a whole number/);
});

test('pollStatus opens at opensAt and closes at closesAt', () => {
  assert.deepEqual(pollStatus(poll, BEFORE), { status: 'upcoming' });
  assert.deepEqual(pollStatus(poll, new Date('2026-12-06T17:00:00Z')), { status: 'open' });
  assert.deepEqual(pollStatus(poll, new Date('2026-12-14T04:59:59Z')), { status: 'open' });
  assert.deepEqual(pollStatus(poll, new Date('2026-12-14T05:00:00Z')), {
    status: 'closed',
    closedAt: poll.closesAt,
  });
});

test('pollStatus closes a poll without closesAt once every team has voted', () => {
  const file = (rosterId: number, votedAt: string): BallotFile => ({
    key: `polls/${untilAllVote.id}/${String(rosterId)}/${String(Date.parse(votedAt))}.json`,
    pollId: untilAllVote.id,
    rosterId,
    votedAt,
  });
  const three = [
    file(1, '2026-12-07T10:00:00.000Z'),
    file(2, '2026-12-07T11:00:00.000Z'),
    // A team's change of vote does not count as another team voting.
    file(2, '2026-12-08T09:00:00.000Z'),
    file(3, '2026-12-07T12:00:00.000Z'),
  ];
  assert.deepEqual(pollStatus(untilAllVote, BEFORE, three), { status: 'upcoming' });
  assert.deepEqual(pollStatus(untilAllVote, AFTER, three), { status: 'open' });
  // A roster outside the league never completes the vote.
  assert.deepEqual(
    pollStatus(untilAllVote, AFTER, [...three, file(9, '2026-12-09T00:00:00.000Z')]),
    {
      status: 'open',
    },
  );
  // It closed when the last team cast its first ballot.
  assert.deepEqual(
    pollStatus(untilAllVote, AFTER, [...three, file(4, '2026-12-09T00:00:00.000Z')]),
    {
      status: 'closed',
      closedAt: '2026-12-09T00:00:00.000Z',
    },
  );
});

test('ballotProblem requires one valid answer set per question', () => {
  assert.equal(ballotProblem(poll, answers), null);
  assert.equal(ballotProblem(poll, { ...answers, adopt: ['with-majority'] }), null);
  assert.match(ballotProblem(poll, { adopt: ['yes'] }) ?? '', /Answer every question/);
  assert.match(ballotProblem(poll, { ...answers, extra: ['x'] }) ?? '', /Unknown question: extra/);
  assert.match(ballotProblem(poll, { ...answers, adopt: ['yes', 'no'] }) ?? '', /invalid answer/);
  assert.match(ballotProblem(poll, { ...answers, adopt: ['maybe'] }) ?? '', /invalid answer/);
  assert.match(
    ballotProblem(poll, { ...answers, 'draft-day': ['aug-22', 'aug-29', 'sep-5'] }) ?? '',
    /invalid answer/,
  );
  assert.match(
    ballotProblem(poll, { ...answers, 'draft-day': ['aug-22', 'aug-22'] }) ?? '',
    /invalid answer/,
  );
  const noDelegation: Poll = {
    ...poll,
    questions: [{ ...poll.questions[0], withMajority: false } as Poll['questions'][number]],
  };
  assert.match(ballotProblem(noDelegation, { adopt: ['with-majority'] }) ?? '', /invalid answer/);
  assert.equal(ballotProblem(poll, null), 'Answers are missing.');
});

test('ballot keys round-trip, with or without the store suffix', () => {
  const ballot: StoredBallot = {
    pollId: 'p-1',
    rosterId: 7,
    votedAt: DURING.toISOString(),
    answers,
  };
  assert.equal(ballotKey(ballot), `polls/p-1/7/${String(DURING.getTime())}.json`);
  assert.deepEqual(parseBallotKey(`polls/p-1/7/${String(DURING.getTime())}-Ab3.json`), {
    key: `polls/p-1/7/${String(DURING.getTime())}-Ab3.json`,
    pollId: 'p-1',
    rosterId: 7,
    votedAt: DURING.toISOString(),
  });
  assert.equal(parseBallotKey('polls/p-1/notes.txt'), null);
  assert.equal(parseBallotKey('other/p-1/7/1.json'), null);
});

test('a team votes once the poll opens, and only then', async () => {
  const { vote, clock, store } = setup(BEFORE);
  const early = await vote({ pollId: poll.id, rosterId: 3, answers });
  assert.equal(early.status, 409);
  assert.deepEqual(await early.json(), { error: 'This poll is not open yet.' });

  clock.at = DURING;
  const accepted = await vote({ pollId: poll.id, rosterId: 3, answers });
  assert.equal(accepted.status, 201);
  assert.deepEqual(await accepted.json(), { votedAt: DURING.toISOString() });
  assert.deepEqual(store.saved, [
    { pollId: poll.id, rosterId: 3, votedAt: DURING.toISOString(), answers },
  ]);

  clock.at = AFTER;
  const late = await vote({ pollId: poll.id, rosterId: 4, answers });
  assert.equal(late.status, 409);
  assert.deepEqual(await late.json(), { error: 'This poll has closed.' });
  assert.equal(store.saved.length, 1);
});

test('a bad ballot is refused without being stored', async () => {
  const { vote, store } = setup(DURING);
  const cases: [unknown, number, RegExp][] = [
    [{ pollId: 'nope', rosterId: 3, answers }, 404, /No poll by that name/],
    [{ pollId: poll.id, rosterId: 0, answers }, 400, /Pick your team/],
    [{ pollId: poll.id, rosterId: 2.5, answers }, 400, /Pick your team/],
    [{ pollId: poll.id, rosterId: '3', answers }, 400, /Pick your team/],
    [{ pollId: poll.id, rosterId: 3, answers: { adopt: ['yes'] } }, 400, /Answer every question/],
    ['{not json', 400, /could not be read/],
    [
      JSON.stringify({ pollId: poll.id, rosterId: 3, answers, pad: 'x'.repeat(10_001) }),
      413,
      /too large/,
    ],
  ];
  for (const [body, status, error] of cases) {
    const response = await vote(body);
    assert.equal(response.status, status, JSON.stringify(body).slice(0, 80));
    assert.match(((await response.json()) as { error: string }).error, error);
  }
  assert.equal(store.saved.length, 0);
});

test('while a poll is open, the detail shows who voted but not how', async () => {
  const { vote, detail, clock } = setup(DURING);
  await vote({ pollId: poll.id, rosterId: 3, answers });
  clock.at = new Date(DURING.getTime() + 60_000);
  await vote({ pollId: poll.id, rosterId: 3, answers: { ...answers, adopt: ['no'] } });
  await vote({ pollId: poll.id, rosterId: 9, answers: { ...answers, adopt: ['with-majority'] } });

  const open = await detail(poll.id);
  assert.equal(open.poll.status, 'open');
  assert.equal(open.resultsVisible, false);
  assert.deepEqual(open.ballots, [
    { rosterId: 3, votedAt: clock.at.toISOString(), changes: 1 },
    { rosterId: 9, votedAt: clock.at.toISOString(), changes: 0 },
  ]);

  clock.at = AFTER;
  const closed = await detail(poll.id);
  assert.equal(closed.poll.status, 'closed');
  assert.equal(closed.resultsVisible, true);
  // The latest ballot counts; the replaced one stays on record but is not shown.
  assert.deepEqual(
    closed.ballots.map((ballot) => [ballot.rosterId, ballot.changes, ballot.answers?.adopt]),
    [
      [3, 1, ['no']],
      [9, 0, ['with-majority']],
    ],
  );
});

test('a poll marked resultsWhileOpen shows how teams voted while open', async () => {
  const { vote, detail } = setup(DURING);
  await vote({ pollId: livePoll.id, rosterId: 5, answers });
  const open = await detail(livePoll.id);
  assert.equal(open.resultsVisible, true);
  assert.deepEqual(open.ballots[0].answers, answers);
});

test('the list gives each poll its status and the teams that voted', async () => {
  const later: Poll = {
    ...poll,
    id: 'next-year',
    opensAt: '2027-01-01T00:00:00Z',
    closesAt: '2027-01-08T00:00:00Z',
  };
  const { vote, handle } = setup(DURING, [poll, later]);
  await vote({ pollId: poll.id, rosterId: 8, answers });
  await vote({ pollId: poll.id, rosterId: 2, answers });
  await vote({ pollId: poll.id, rosterId: 8, answers });

  const response = await handle(new Request('https://grundle.test/api/polls'));
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const body = (await response.json()) as PollsResponse;
  assert.deepEqual(
    body.polls.map((entry) => [entry.id, entry.status, entry.votedRosterIds]),
    [
      [poll.id, 'open', [2, 8]],
      ['next-year', 'upcoming', []],
    ],
  );
  assert.equal(body.now, DURING.toISOString());
});

test('unknown polls, other methods, and store failures get clear errors', async () => {
  const { handle, detail, store } = setup(DURING);
  assert.deepEqual(await detail('missing'), { error: 'No poll by that name.' });

  const put = await handle(new Request('https://grundle.test/api/polls', { method: 'PUT' }));
  assert.equal(put.status, 405);
  assert.equal(put.headers.get('Allow'), 'GET, POST');

  store.failing = true;
  const originalError = console.error;
  console.error = () => {};
  try {
    const failed = await handle(new Request('https://grundle.test/api/polls'));
    assert.equal(failed.status, 500);
    assert.deepEqual(await failed.json(), {
      error: 'Polls are unavailable right now. Try again shortly.',
    });
  } finally {
    console.error = originalError;
  }
});

test('ballots on any deployment but production go under preview/', () => {
  assert.equal(ballotNamespace('production'), '');
  assert.equal(ballotNamespace('preview'), 'preview/');
  assert.equal(ballotNamespace(undefined), 'preview/');
});

test('the Blob store writes private files under its namespace and reads them back', async () => {
  const ballot: StoredBallot = {
    pollId: 'p-1',
    rosterId: 7,
    votedAt: DURING.toISOString(),
    answers,
  };
  const calls: { method: string; args: unknown[] }[] = [];
  const pages = [
    {
      blobs: [{ pathname: `preview/polls/p-1/7/${String(DURING.getTime())}-Ab3.json` }],
      hasMore: true,
      cursor: 'next',
    },
    { blobs: [{ pathname: 'preview/polls/p-1/notes.txt' }], hasMore: false },
  ];
  const client = {
    put: (async (...args: unknown[]) => {
      calls.push({ method: 'put', args });
      return {};
    }) as unknown as BlobClient['put'],
    list: (async (...args: unknown[]) => {
      calls.push({ method: 'list', args });
      return pages.shift();
    }) as unknown as BlobClient['list'],
    get: (async (...args: unknown[]) => {
      calls.push({ method: 'get', args });
      return args[0] === 'missing'
        ? null
        : { statusCode: 200, stream: new Response(JSON.stringify(ballot)).body };
    }) as unknown as BlobClient['get'],
  };
  const store = blobStore('preview/', client);

  await store.save(ballot);
  const files = await store.list('p-1');
  assert.deepEqual(await store.read(files[0]), ballot);
  await assert.rejects(store.read({ ...files[0], key: 'missing' }), /could not be read/);

  assert.deepEqual(calls.slice(0, 4), [
    {
      method: 'put',
      args: [
        `preview/polls/p-1/7/${String(DURING.getTime())}.json`,
        JSON.stringify(ballot),
        { access: 'private', contentType: 'application/json', addRandomSuffix: true },
      ],
    },
    { method: 'list', args: [{ prefix: 'preview/polls/p-1/', cursor: undefined }] },
    { method: 'list', args: [{ prefix: 'preview/polls/p-1/', cursor: 'next' }] },
    {
      method: 'get',
      args: [
        `preview/polls/p-1/7/${String(DURING.getTime())}-Ab3.json`,
        { access: 'private', useCache: false },
      ],
    },
  ]);
  assert.deepEqual(files, [
    {
      key: `preview/polls/p-1/7/${String(DURING.getTime())}-Ab3.json`,
      pollId: 'p-1',
      rosterId: 7,
      votedAt: DURING.toISOString(),
    },
  ]);
});

test('a poll without closesAt takes votes from its teams until all have voted, then shows results', async () => {
  const { vote, clock, detail, handle, store } = setup(DURING, [untilAllVote]);
  const ballot = (rosterId: number, choice: string) => ({
    pollId: untilAllVote.id,
    rosterId,
    answers: { adopt: [choice] },
  });

  const outsider = await vote(ballot(5, 'yes'));
  assert.equal(outsider.status, 400);
  assert.deepEqual(await outsider.json(), { error: 'Pick your team.' });

  for (const [rosterId, choice] of [
    [1, 'yes'],
    [2, 'no'],
    [3, 'with-majority'],
  ] as const) {
    assert.equal((await vote(ballot(rosterId, choice))).status, 201);
  }
  clock.at = new Date(DURING.getTime() + 60_000);
  // Team 1 changes its vote; the poll stays open for team 4.
  assert.equal((await vote(ballot(1, 'no'))).status, 201);
  const open = await detail(untilAllVote.id);
  assert.equal(open.poll.status, 'open');
  assert.equal(open.resultsVisible, false);
  assert.equal(open.poll.closedAt, undefined);

  clock.at = new Date(DURING.getTime() + 120_000);
  assert.equal((await vote(ballot(4, 'yes'))).status, 201);

  clock.at = new Date(DURING.getTime() + 180_000);
  const late = await vote(ballot(1, 'yes'));
  assert.equal(late.status, 409);
  assert.deepEqual(await late.json(), { error: 'This poll has closed.' });
  assert.equal(store.saved.length, 5);

  const closed = await detail(untilAllVote.id);
  assert.equal(closed.poll.status, 'closed');
  assert.equal(closed.poll.closedAt, new Date(DURING.getTime() + 120_000).toISOString());
  assert.equal(closed.resultsVisible, true);
  assert.deepEqual(
    closed.ballots.map((entry) => [entry.rosterId, entry.answers?.adopt[0], entry.changes]),
    [
      [1, 'no', 1],
      [2, 'no', 0],
      [3, 'with-majority', 0],
      [4, 'yes', 0],
    ],
  );

  const list = (await (
    await handle(new Request('https://grundle.test/api/polls'))
  ).json()) as PollsResponse;
  assert.equal(list.polls[0].status, 'closed');
  assert.equal(list.polls[0].closedAt, closed.poll.closedAt);
  assert.deepEqual(list.polls[0].votedRosterIds, [1, 2, 3, 4]);
});
