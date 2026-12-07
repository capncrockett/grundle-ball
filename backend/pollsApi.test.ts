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
  clientIp,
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
  teamCount: 12,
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
// No closesAt: open until a change to polls.json adds one. A 4-team league.
const openEnded: Poll = {
  id: 'open-ended',
  title: 'Open until the Commissioner closes it',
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

function setup(at: Date, polls: Poll[] = [poll]) {
  const store = memoryStore();
  const clock = { at };
  const handle = createPollsHandler({ polls: () => polls, store, now: () => clock.at });
  const vote = (body: unknown, headers: Record<string, string> = {}) =>
    handle(
      new Request('https://grundle.test/api/polls', {
        method: 'POST',
        headers,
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
    /opensAt must be a real date and time with an offset/,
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

  assert.deepEqual(validatePolls([openEnded]), [openEnded]);
  assert.throws(broken({ teamCount: undefined }), /teamCount must be a whole number from 2 to 32/);
  assert.throws(broken({ teamCount: 1 }), /teamCount must be a whole number from 2 to 32/);
  assert.throws(broken({ teamCount: 12.5 }), /teamCount must be a whole number/);
});

test('validatePolls refuses impossible dates and times instead of moving them', () => {
  const at = (closesAt: string) => () => validatePolls([{ ...poll, closesAt }]);
  // Date.parse would quietly turn each of these into a different moment.
  for (const impossible of [
    '2027-02-29T21:00:00-08:00', // 2027 is not a leap year
    '2026-04-31T21:00:00-07:00', // April has 30 days
    '2026-12-13T25:00:00-08:00',
    '2026-12-13T21:60:00-08:00',
    '2026-12-13T21:00:61-08:00',
    '2026-13-01T21:00:00-08:00',
    '2026-12-13T21:00:00-24:00',
    '2026-12-13T24:00:00-08:00', // Date.parse reads it as midnight the next day
    '2026-12-31T23:59:60Z', // a leap second: Temporal reads 23:59:59, Date.parse gives NaN
  ]) {
    assert.throws(at(impossible), /closesAt must be a real date and time/, impossible);
  }
  for (const real of [
    '2028-02-29T21:00:00-08:00', // a leap day
    '2026-12-13T21:00-08:00', // seconds are optional
    '2026-12-13T21:00:00.500Z',
    '2026-12-13T21:00:00+14:00',
  ]) {
    assert.doesNotThrow(at(real), real);
  }
});

test('pollStatus opens at opensAt and closes at closesAt', () => {
  assert.deepEqual(pollStatus(poll, BEFORE), { status: 'upcoming' });
  assert.deepEqual(pollStatus(poll, new Date('2026-12-06T17:00:00Z')), { status: 'open' });
  assert.deepEqual(pollStatus(poll, new Date('2026-12-14T04:59:59Z')), { status: 'open' });
  assert.deepEqual(pollStatus(poll, new Date('2026-12-14T05:00:00Z')), {
    status: 'closed',
    closedAt: poll.closesAt,
  });
  assert.deepEqual(pollStatus(openEnded, BEFORE), { status: 'upcoming' });
  assert.deepEqual(pollStatus(openEnded, new Date('2030-01-01T00:00:00Z')), { status: 'open' });
});

test('pollStatus closes a poll once every team has voted', () => {
  const file = (rosterId: number, votedAt: string): BallotFile => ({
    key: `polls/${openEnded.id}/${String(rosterId)}/${String(Date.parse(votedAt))}.json`,
    pollId: openEnded.id,
    rosterId,
    votedAt,
  });
  const three = [
    file(1, '2026-12-07T10:00:00.000Z'),
    file(2, '2026-12-07T11:00:00.000Z'),
    // A team changing its vote is not another team voting.
    file(2, '2026-12-08T09:00:00.000Z'),
    file(3, '2026-12-07T12:00:00.000Z'),
  ];
  const later = new Date('2030-01-01T00:00:00Z');
  assert.deepEqual(pollStatus(openEnded, BEFORE, three), { status: 'upcoming' });
  assert.deepEqual(pollStatus(openEnded, later, three), { status: 'open' });
  // A roster outside the 4-team league never completes it.
  assert.deepEqual(pollStatus(openEnded, later, [...three, file(5, '2026-12-09T00:00:00.000Z')]), {
    status: 'open',
  });
  // It closed when the last team cast its first ballot.
  const all = [...three, file(4, '2026-12-09T00:00:00.000Z')];
  assert.deepEqual(pollStatus(openEnded, later, all), {
    status: 'closed',
    closedAt: '2026-12-09T00:00:00.000Z',
  });
  // A dated poll closes early once every team has voted...
  const dated: Poll = { ...openEnded, closesAt: '2026-12-10T00:00:00.000Z' };
  assert.deepEqual(pollStatus(dated, new Date('2026-12-09T12:00:00Z'), all), {
    status: 'closed',
    closedAt: '2026-12-09T00:00:00.000Z',
  });
  // ...but a ballot from closesAt on cannot complete it.
  const tooLate = [...three, file(4, dated.closesAt as string)];
  assert.deepEqual(pollStatus(dated, new Date('2026-12-09T12:00:00Z'), tooLate), {
    status: 'open',
  });
  assert.deepEqual(pollStatus(dated, later, tooLate), {
    status: 'closed',
    closedAt: dated.closesAt,
  });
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
    // No client address header in this request.
    { pollId: poll.id, rosterId: 3, votedAt: DURING.toISOString(), answers, ip: null },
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
    // The poll's league has 12 teams.
    [{ pollId: poll.id, rosterId: 13, answers }, 400, /Pick your team/],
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

test('the detail gives a vote count, and totals once closed, but never which team voted or how', async () => {
  const { vote, detail, clock } = setup(DURING);
  await vote({ pollId: poll.id, rosterId: 3, answers });
  clock.at = new Date(DURING.getTime() + 60_000);
  await vote({ pollId: poll.id, rosterId: 3, answers: { ...answers, adopt: ['no'] } });
  await vote({ pollId: poll.id, rosterId: 9, answers: { ...answers, adopt: ['with-majority'] } });

  const open = await detail(poll.id);
  assert.deepEqual(Object.keys(open).sort(), ['now', 'poll', 'results', 'voteCount']);
  assert.equal(open.poll.status, 'open');
  assert.equal(open.voteCount, 2);
  assert.equal(open.results, null);

  clock.at = AFTER;
  const closed = await detail(poll.id);
  assert.equal(closed.poll.status, 'closed');
  assert.equal(closed.voteCount, 2);
  // Team 3's latest ballot counts; the replaced one stays on record but is not counted.
  assert.deepEqual(closed.results, {
    adopt: { yes: 0, no: 1, 'with-majority': 1 },
    'draft-day': { 'aug-22': 2, 'aug-29': 0, 'sep-5': 2 },
  });
  assert.doesNotMatch(JSON.stringify(closed), /roster|votedAt|changes/i);
});

test('no poll shows totals while it is open, so a new vote cannot be traced', async () => {
  // The old opt-in for live totals is gone; a poll that asks for it is refused.
  assert.throws(
    () => validatePolls([{ ...poll, resultsWhileOpen: true }]),
    /unknown field resultsWhileOpen/,
  );
  const { vote, detail } = setup(DURING);
  await vote({ pollId: poll.id, rosterId: 5, answers });
  const open = await detail(poll.id);
  assert.equal(open.voteCount, 1);
  assert.equal(open.results, null);
});

test('the list gives each poll its status and how many teams voted', async () => {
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
    body.polls.map((entry) => [entry.id, entry.status, entry.voteCount]),
    [
      [poll.id, 'open', 2],
      ['next-year', 'upcoming', 0],
    ],
  );
  assert.equal(body.now, DURING.toISOString());
  assert.doesNotMatch(JSON.stringify(body), /roster/i);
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

test('a poll closes itself once every team has voted, then shows the totals', async () => {
  const { vote, clock, detail, handle, store } = setup(DURING, [openEnded]);
  const ballot = (rosterId: number, choice: string) => ({
    pollId: openEnded.id,
    rosterId,
    answers: { adopt: [choice] },
  });

  // Roster 5 is not in this 4-team league.
  assert.equal((await vote(ballot(5, 'yes'))).status, 400);
  for (const [rosterId, choice] of [
    [1, 'yes'],
    [2, 'no'],
    [3, 'with-majority'],
  ] as const) {
    assert.equal((await vote(ballot(rosterId, choice))).status, 201);
  }
  // Team 1 changes its vote; the poll waits for team 4.
  clock.at = new Date(DURING.getTime() + 60_000);
  assert.equal((await vote(ballot(1, 'no'))).status, 201);
  const waiting = await detail(openEnded.id);
  assert.equal(waiting.poll.status, 'open');
  assert.equal(waiting.poll.closedAt, undefined);
  assert.equal(waiting.voteCount, 3);
  assert.equal(waiting.results, null);

  const lastVoteAt = new Date(DURING.getTime() + 120_000);
  clock.at = lastVoteAt;
  assert.equal((await vote(ballot(4, 'yes'))).status, 201);

  clock.at = new Date(DURING.getTime() + 180_000);
  const late = await vote(ballot(1, 'yes'));
  assert.equal(late.status, 409);
  assert.deepEqual(await late.json(), { error: 'This poll has closed.' });
  assert.equal(store.saved.length, 5);

  const closed = await detail(openEnded.id);
  assert.equal(closed.poll.status, 'closed');
  assert.equal(closed.poll.closedAt, lastVoteAt.toISOString());
  assert.equal(closed.voteCount, 4);
  // Team 1's change counts; it came before the poll closed.
  assert.deepEqual(closed.results, { adopt: { yes: 1, no: 2, 'with-majority': 1 } });
  assert.doesNotMatch(JSON.stringify(closed), /roster/i);

  const list = (await (
    await handle(new Request('https://grundle.test/api/polls'))
  ).json()) as PollsResponse;
  assert.deepEqual(
    list.polls.map((entry) => [entry.status, entry.closedAt, entry.voteCount]),
    [['closed', lastVoteAt.toISOString(), 4]],
  );
});

test('a PR can close a poll before every team has voted', async () => {
  const definitions = [openEnded];
  const { vote, clock, detail } = setup(DURING, definitions);
  const ballot = (rosterId: number, choice: string) => ({
    pollId: openEnded.id,
    rosterId,
    answers: { adopt: [choice] },
  });
  assert.equal((await vote(ballot(1, 'yes'))).status, 201);
  assert.equal((await vote(ballot(2, 'no'))).status, 201);
  clock.at = new Date(DURING.getTime() + 60_000);
  assert.equal((await vote(ballot(1, 'no'))).status, 201);

  // The Commissioner's change closes it as of a time before that change of vote.
  const closesAt = new Date(DURING.getTime() + 30_000).toISOString();
  definitions[0] = { ...openEnded, closesAt };
  clock.at = new Date(DURING.getTime() + 120_000);
  assert.equal((await vote(ballot(3, 'yes'))).status, 409);

  const closed = await detail(openEnded.id);
  assert.equal(closed.poll.status, 'closed');
  assert.equal(closed.poll.closedAt, closesAt);
  assert.equal(closed.voteCount, 2);
  // Team 1's vote after closesAt does not count.
  assert.deepEqual(closed.results, { adopt: { yes: 1, no: 1, 'with-majority': 0 } });
});

test('question and option ids that share a name with built-in object properties work', async () => {
  const builtIns: Poll = {
    id: 'built-ins',
    title: 'Built-in names',
    opensAt: poll.opensAt,
    closesAt: poll.closesAt,
    teamCount: 12,
    questions: [
      {
        id: 'constructor',
        type: 'choice',
        prompt: 'Pick one',
        options: [
          { id: 'tostring', label: 'A' },
          { id: 'valueof', label: 'B' },
        ],
      },
    ],
  };
  assert.deepEqual(validatePolls([builtIns]), [builtIns]);
  // A ballot that leaves the question out is incomplete, not answered by Object.
  assert.match(ballotProblem(builtIns, {}) ?? '', /Answer every question/);

  const { vote, detail, clock, store } = setup(DURING, [builtIns]);
  assert.equal(
    (await vote({ pollId: builtIns.id, rosterId: 1, answers: { constructor: ['tostring'] } }))
      .status,
    201,
  );
  // A ballot stored before the question existed has no answer for it.
  await store.save({
    pollId: builtIns.id,
    rosterId: 2,
    votedAt: DURING.toISOString(),
    answers: {},
  });
  clock.at = AFTER;
  const closed = await detail(builtIns.id);
  assert.equal(closed.voteCount, 2);
  assert.deepEqual(closed.results, { constructor: { tostring: 1, valueof: 0 } });
});

test('a ballot stored at exactly closesAt is not counted, as one sent then is refused', async () => {
  const closesAt = '2026-12-10T12:00:00.000Z';
  const dated: Poll = { ...openEnded, closesAt };
  const { vote, detail, clock, store } = setup(new Date(closesAt), [dated]);
  const ballot = { pollId: dated.id, rosterId: 1, answers: { adopt: ['yes'] } };
  assert.equal((await vote(ballot)).status, 409);

  // Stored before a PR added this closesAt, stamped at that same instant.
  await store.save({ ...ballot, votedAt: closesAt });
  await store.save({ ...ballot, rosterId: 2, votedAt: '2026-12-10T11:59:59.999Z' });
  clock.at = AFTER;
  const closed = await detail(dated.id);
  assert.equal(closed.voteCount, 1);
  assert.deepEqual(closed.results, { adopt: { yes: 1, no: 0, 'with-majority': 0 } });
});

test('clientIp reads the client address Vercel reports, first header present', () => {
  // SYNTHETIC addresses from the documentation ranges (RFC 5737, RFC 3849).
  const from = (headers: Record<string, string>) =>
    clientIp(new Request('https://grundle.test/api/polls', { headers }));
  assert.equal(from({}), null);
  assert.equal(from({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }), '203.0.113.7');
  assert.equal(
    from({ 'x-real-ip': '2001:db8::7', 'x-forwarded-for': '198.51.100.1' }),
    '2001:db8::7',
  );
  assert.equal(
    from({
      'x-vercel-forwarded-for': '203.0.113.9',
      'x-real-ip': '198.51.100.2',
      'x-forwarded-for': '198.51.100.3',
    }),
    '203.0.113.9',
  );
  assert.equal(from({ 'x-forwarded-for': ' , 198.51.100.4' }), null);
  assert.equal(from({ 'x-real-ip': 'x'.repeat(500) })?.length, 64);
});

test("a ballot keeps the voter's IP privately, and no response ever includes it", async () => {
  const ip = '203.0.113.42';
  const { vote, detail, handle, clock, store } = setup(DURING);
  assert.equal(
    (await vote({ pollId: poll.id, rosterId: 3, answers }, { 'x-vercel-forwarded-for': ip }))
      .status,
    201,
  );
  assert.equal((await vote({ pollId: poll.id, rosterId: 4, answers })).status, 201);
  assert.deepEqual(
    store.saved.map((ballot) => ballot.ip),
    [ip, null],
  );

  const responses: string[] = [];
  for (const at of [DURING, AFTER]) {
    clock.at = at;
    responses.push(JSON.stringify(await detail(poll.id)));
    responses.push(await (await handle(new Request('https://grundle.test/api/polls'))).text());
  }
  for (const body of responses) assert.doesNotMatch(body, /203\.0\.113|"ip"/);
});
