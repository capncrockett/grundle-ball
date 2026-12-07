import { votedBeforeClose } from './deviceVote';
import { answerLabel } from './format';
import type { PollWithStatus } from './types';
import { mockOpenEndedPoll, mockOpenPoll } from '../test/fixtures/polls';

// SYNTHETIC polls. The boundaries match the polls function's counting: a vote
// at closesAt is refused, and the vote that completes the league counts.
describe('votedBeforeClose', () => {
  it('counts a vote before closesAt and none from closesAt on', () => {
    const poll: PollWithStatus = {
      ...mockOpenPoll,
      closesAt: '2026-12-10T12:00:00.000Z',
      status: 'closed',
      closedAt: '2026-12-10T12:00:00.000Z',
    };
    expect(votedBeforeClose(poll, '2026-12-10T11:59:59.999Z')).toBe(true);
    expect(votedBeforeClose(poll, '2026-12-10T12:00:00.000Z')).toBe(false);
  });

  it('counts the vote that completed the league, and none after it', () => {
    const poll: PollWithStatus = {
      ...mockOpenEndedPoll,
      status: 'closed',
      closedAt: '2026-12-09T08:00:00.000Z',
    };
    expect(votedBeforeClose(poll, '2026-12-09T08:00:00.000Z')).toBe(true);
    expect(votedBeforeClose(poll, '2026-12-09T08:00:00.001Z')).toBe(false);
  });
});

describe('answerLabel', () => {
  const [adopt, weekend] = mockOpenPoll.questions;

  it('reads answers as the ballot shows them', () => {
    expect(answerLabel(adopt, 'with-majority')).toBe("I'm with the majority");
    expect(answerLabel(weekend, 'aug-29')).toBe('August 29');
  });

  it('falls back to the id for an answer the question no longer offers', () => {
    expect(answerLabel(weekend, 'sep-12')).toBe('sep-12');
    expect(answerLabel(adopt, 'constructor')).toBe('constructor');
  });
});
