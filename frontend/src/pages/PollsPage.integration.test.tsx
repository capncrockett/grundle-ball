import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import PollsPage from './PollsPage';
import { formatPollTime } from '../polls/format';
import type { PollsResponse } from '../polls/types';
import { server } from '../test/server';
import { renderWithRouter } from '../test/testUtils';
import {
  mockClosedPoll,
  mockOpenEndedPoll,
  mockOpenPoll,
  mockPollNow,
  mockPollsResponse,
  mockUpcomingPoll,
} from '../test/fixtures/polls';

// SYNTHETIC polls (test/fixtures/polls.ts).
describe('PollsPage', () => {
  it('lists open polls first, then upcoming, then closed, each linking to its page', async () => {
    server.use(http.get('*/api/polls', () => HttpResponse.json(mockPollsResponse)));
    renderWithRouter(<PollsPage />, { route: '/polls' });

    expect(await screen.findByRole('heading', { name: 'Open' })).toBeInTheDocument();
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(['Open', 'Upcoming', 'Closed']);

    const open = within(screen.getByRole('region', { name: 'Open' }));
    expect(open.getByRole('link')).toHaveAttribute('href', `/polls/${mockOpenPoll.id}`);
    expect(open.getByRole('link')).toHaveTextContent(
      `Keeper Bowl re-voteOpenOpen until ${formatPollTime(mockOpenPoll.closesAt)}2 teams have voted`,
    );

    const upcoming = within(screen.getByRole('region', { name: 'Upcoming' }));
    expect(upcoming.getByRole('link')).toHaveTextContent(
      `Opens ${formatPollTime(mockUpcomingPoll.opensAt)}`,
    );
    expect(upcoming.queryByText(/have voted/)).not.toBeInTheDocument();

    const closed = within(screen.getByRole('region', { name: 'Closed' }));
    expect(closed.getByRole('link')).toHaveTextContent(
      `Closed ${formatPollTime(mockClosedPoll.closesAt)}11 teams have voted`,
    );
  });

  it('lists a poll open until every team votes after dated ones, and dates one closed by the last vote', async () => {
    const closedAt = '2026-12-08T03:00:00.000Z';
    const response = {
      now: mockPollNow,
      polls: [
        { ...mockOpenEndedPoll, status: 'open', votedRosterIds: [1] },
        { ...mockOpenPoll, status: 'open', votedRosterIds: [2, 5] },
        {
          ...mockOpenEndedPoll,
          id: 'closed-by-the-last-vote',
          status: 'closed',
          closedAt,
          votedRosterIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        },
      ],
    } satisfies PollsResponse;
    server.use(http.get('*/api/polls', () => HttpResponse.json(response)));
    renderWithRouter(<PollsPage />, { route: '/polls' });

    const open = within(await screen.findByRole('region', { name: 'Open' }));
    const links = open.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      `/polls/${mockOpenPoll.id}`,
      `/polls/${mockOpenEndedPoll.id}`,
    ]);
    expect(links[1]).toHaveTextContent('Open until every team has voted1 team has voted');
    const closed = within(screen.getByRole('region', { name: 'Closed' }));
    expect(closed.getByRole('link')).toHaveTextContent(
      `Closed ${formatPollTime(closedAt)}12 teams have voted`,
    );
  });

  it('says when there are no polls yet', async () => {
    server.use(http.get('*/api/polls', () => HttpResponse.json({ now: mockPollNow, polls: [] })));
    renderWithRouter(<PollsPage />, { route: '/polls' });

    expect(
      await screen.findByText(
        'No polls yet. When the league has something to vote on, it will be here.',
      ),
    ).toBeInTheDocument();
  });

  it("shows the polls function's own error", async () => {
    server.use(
      http.get('*/api/polls', () =>
        HttpResponse.json(
          { error: 'Polls are unavailable right now. Try again shortly.' },
          { status: 500 },
        ),
      ),
    );
    renderWithRouter(<PollsPage />, { route: '/polls' });

    expect(
      await screen.findByText(
        'Failed to load polls: Polls are unavailable right now. Try again shortly.',
      ),
    ).toBeInTheDocument();
  });
});
