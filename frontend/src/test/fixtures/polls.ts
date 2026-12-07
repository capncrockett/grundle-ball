// frontend/src/test/fixtures/polls.ts
//
// SYNTHETIC polls and vote totals for page and browser tests. Roster ids match
// the Sleeper fixtures (1-12), a 12-team league.

import type { Poll, PollDetailResponse, PollStatus, PollsResponse } from '../../polls/types';

export const mockPollNow = '2026-12-08T20:00:00.000Z';

export const mockOpenPoll = {
  id: 'keeper-bowl-revote',
  title: 'Keeper Bowl re-vote',
  description: 'The proposal fell one vote short in 2026.\n\nThis vote decides 2027.',
  opensAt: '2026-12-06T09:00:00-08:00',
  closesAt: '2026-12-13T21:00:00-08:00',
  teamCount: 12,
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
  teamCount: 12,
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

// No closesAt: open until the Commissioner closes it.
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
    { ...withStatus(mockClosedPoll, 'closed'), voteCount: 11 },
    { ...withStatus(mockUpcomingPoll, 'upcoming'), voteCount: 0 },
    { ...withStatus(mockOpenPoll, 'open'), voteCount: 2 },
  ],
};

/** A count only: totals stay hidden while the poll is open. */
export const mockOpenPollDetail: PollDetailResponse = {
  now: mockPollNow,
  poll: withStatus(mockOpenPoll, 'open'),
  voteCount: 2,
  results: null,
};

// 11 of 12 teams voted: 5 yes, 3 no, and 3 with the majority, so 8-3
// effective with 9 required. It fails, much like the constitution's 2026 vote.
export const mockClosedPollDetail: PollDetailResponse = {
  now: mockPollNow,
  poll: withStatus(mockClosedPoll, 'closed'),
  voteCount: 11,
  results: {
    adopt: { yes: 5, no: 3, 'with-majority': 3 },
    'draft-weekend': { 'aug-22': 6, 'aug-29': 4, 'sep-5': 2 },
  },
};

export const mockUpcomingPollDetail: PollDetailResponse = {
  now: mockPollNow,
  poll: withStatus(mockUpcomingPoll, 'upcoming'),
  voteCount: 0,
  results: null,
};
