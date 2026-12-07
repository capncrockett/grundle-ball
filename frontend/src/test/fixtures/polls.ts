// frontend/src/test/fixtures/polls.ts
//
// SYNTHETIC polls and ballots for page and browser tests. Roster ids match the
// Sleeper fixtures (1-12).

import type {
  Ballot,
  Poll,
  PollDetailResponse,
  PollStatus,
  PollsResponse,
} from '../../polls/types';

export const mockPollNow = '2026-12-08T20:00:00.000Z';

export const mockOpenPoll = {
  id: 'keeper-bowl-revote',
  title: 'Keeper Bowl re-vote',
  description: 'The proposal fell one vote short in 2026.\n\nThis vote decides 2027.',
  opensAt: '2026-12-06T09:00:00-08:00',
  closesAt: '2026-12-13T21:00:00-08:00',
  questions: [
    {
      id: 'adopt',
      type: 'yes-no',
      prompt: 'Adopt the Keeper Bowl bracket for 2027?',
      threshold: 'three-quarters',
      withMajority: true,
    },
    {
      id: 'draft-weekend',
      type: 'choice',
      prompt: 'Which draft weekends work for you?',
      options: [
        { id: 'aug-22', label: 'August 22' },
        { id: 'aug-29', label: 'August 29' },
        { id: 'sep-5', label: 'September 5' },
      ],
      maxChoices: 2,
    },
  ],
} satisfies Poll;

export const mockUpcomingPoll = {
  id: 'trophy-design',
  title: 'Trophy design',
  opensAt: '2026-12-20T09:00:00-08:00',
  closesAt: '2026-12-27T21:00:00-08:00',
  questions: [
    {
      id: 'design',
      type: 'choice',
      prompt: 'Which design?',
      options: [
        { id: 'cup', label: 'Cup' },
        { id: 'belt', label: 'Belt' },
      ],
    },
  ],
} satisfies Poll;

export const mockClosedPoll = {
  ...mockOpenPoll,
  id: 'keeper-bowl-2026',
  title: 'Keeper Bowl proposal',
  description: undefined,
  opensAt: '2026-08-01T09:00:00-07:00',
  closesAt: '2026-08-08T21:00:00-07:00',
} satisfies Poll;

// SYNTHETIC: open until each of the 12 teams has voted, so it has no closesAt.
export const mockOpenEndedPoll = {
  id: 'rookie-draft-order',
  title: 'Rookie draft order',
  opensAt: '2026-12-07T09:00:00-08:00',
  teamCount: 12,
  questions: [mockOpenPoll.questions[0]],
} satisfies Poll;

const withStatus = (poll: Poll, status: PollStatus) => ({ ...poll, status });

export const mockPollsResponse: PollsResponse = {
  now: mockPollNow,
  polls: [
    {
      ...withStatus(mockClosedPoll, 'closed'),
      votedRosterIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    },
    { ...withStatus(mockUpcomingPoll, 'upcoming'), votedRosterIds: [] },
    { ...withStatus(mockOpenPoll, 'open'), votedRosterIds: [2, 5] },
  ],
};

const at = (minutes: number) => new Date(Date.parse(mockPollNow) - minutes * 60_000).toISOString();

/** Turnout only: answers stay hidden while the poll is open. */
export const mockOpenPollDetail: PollDetailResponse = {
  now: mockPollNow,
  poll: withStatus(mockOpenPoll, 'open'),
  resultsVisible: false,
  ballots: [
    { rosterId: 2, votedAt: at(90), changes: 0 },
    { rosterId: 5, votedAt: at(30), changes: 2 },
  ],
};

// 5 yes, 3 no, 3 with the majority, and roster 12 did not vote: 8-3 effective
// with 9 required, so it fails, much like the constitution's 2026 vote.
const closedAnswers: Record<number, { adopt: string; weekends: string[] }> = {
  1: { adopt: 'yes', weekends: ['aug-22'] },
  2: { adopt: 'yes', weekends: ['aug-22', 'aug-29'] },
  3: { adopt: 'yes', weekends: ['aug-29'] },
  4: { adopt: 'yes', weekends: ['aug-22'] },
  5: { adopt: 'yes', weekends: ['sep-5'] },
  6: { adopt: 'no', weekends: ['aug-22'] },
  7: { adopt: 'no', weekends: ['aug-29'] },
  8: { adopt: 'no', weekends: ['sep-5'] },
  9: { adopt: 'with-majority', weekends: ['aug-22'] },
  10: { adopt: 'with-majority', weekends: ['aug-29'] },
  11: { adopt: 'with-majority', weekends: ['aug-22'] },
};

export const mockClosedPollDetail: PollDetailResponse = {
  now: mockPollNow,
  poll: withStatus(mockClosedPoll, 'closed'),
  resultsVisible: true,
  ballots: Object.entries(closedAnswers).map(([rosterId, { adopt, weekends }], index): Ballot => ({
    rosterId: Number(rosterId),
    votedAt: new Date(Date.parse('2026-08-02T16:00:00Z') + index * 3_600_000).toISOString(),
    changes: 0,
    answers: { adopt: [adopt], 'draft-weekend': weekends },
  })),
};

export const mockUpcomingPollDetail: PollDetailResponse = {
  now: mockPollNow,
  poll: withStatus(mockUpcomingPoll, 'upcoming'),
  resultsVisible: false,
  ballots: [],
};
