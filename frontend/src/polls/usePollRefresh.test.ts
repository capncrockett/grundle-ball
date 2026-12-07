import { nextBoundaryDelay } from './usePollRefresh';
import type { PollDetailResponse } from './types';
import { mockOpenEndedPoll, mockOpenPoll } from '../test/fixtures/polls';

// SYNTHETIC poll details; times are on the server's clock (detail.now).
const NOW = '2026-12-08T20:00:00.000Z';
const at = (poll: PollDetailResponse['poll']): PollDetailResponse => ({
  now: NOW,
  poll,
  voteCount: 0,
  results: null,
});

describe('nextBoundaryDelay', () => {
  it('waits for an upcoming poll to open, just past the moment on the server', () => {
    const poll = {
      ...mockOpenPoll,
      opensAt: '2026-12-08T20:01:00.000Z',
      status: 'upcoming' as const,
    };
    expect(nextBoundaryDelay(at(poll))).toBe(60_250);
  });

  it('waits for an open poll to reach closesAt', () => {
    const poll = { ...mockOpenPoll, closesAt: '2026-12-08T21:00:00.000Z', status: 'open' as const };
    expect(nextBoundaryDelay(at(poll))).toBe(3_600_250);
  });

  it('has nothing to wait for without a clock boundary ahead', () => {
    expect(nextBoundaryDelay(at({ ...mockOpenEndedPoll, status: 'open' }))).toBeNull();
    expect(nextBoundaryDelay(at({ ...mockOpenPoll, status: 'closed' }))).toBeNull();
  });

  it('leaves a boundary beyond the timer limit to a return to the tab', () => {
    const poll = { ...mockOpenPoll, closesAt: '2027-02-01T00:00:00.000Z', status: 'open' as const };
    expect(nextBoundaryDelay(at(poll))).toBeNull();
  });

  it('measures on the server clock, whatever the device clock says', () => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2030-01-01T00:00:00Z'));
    const poll = {
      ...mockOpenPoll,
      opensAt: '2026-12-08T20:00:10.000Z',
      status: 'upcoming' as const,
    };
    expect(nextBoundaryDelay(at(poll))).toBe(10_250);
    jest.restoreAllMocks();
  });
});
