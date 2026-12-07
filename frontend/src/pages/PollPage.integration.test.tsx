import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import PollPage, { POLL_TEAM_STORAGE_KEY } from './PollPage';
import { formatPollTime } from '../polls/format';
import type { PollDetailResponse, VoteRequest } from '../polls/types';
import { server } from '../test/server';
import { renderWithRouter } from '../test/testUtils';
import {
  mockClosedPollDetail,
  mockOpenEndedPoll,
  mockOpenPoll,
  mockOpenPollDetail,
  mockPollNow,
  mockUpcomingPollDetail,
} from '../test/fixtures/polls';
import { mockSleeperLeague, mockSleeperRosters, mockSleeperUsers } from '../test/fixtures/sleeper';
import { mergeRostersAndUsersToTeams } from '../utils/sleeperTransforms';

// SYNTHETIC polls (test/fixtures/polls.ts) over the Sleeper fixture teams.
const teams = mergeRostersAndUsersToTeams(mockSleeperRosters, mockSleeperUsers, mockSleeperLeague);
const teamName = (rosterId: number) => {
  const team = teams.find((candidate) => candidate.sleeperRosterId === rosterId);
  if (!team) throw new Error(`No fixture team ${rosterId.toString()}`);
  return team.teamName;
};

function renderPoll(id: string, details: Record<string, PollDetailResponse>) {
  server.use(
    http.get('*/api/polls', ({ request }) => {
      const pollId = new URL(request.url).searchParams.get('id') ?? '';
      return pollId in details
        ? HttpResponse.json(details[pollId])
        : HttpResponse.json({ error: 'No poll by that name.' }, { status: 404 });
    }),
  );
  return renderWithRouter(
    <Routes>
      <Route path="/polls/:pollId" element={<PollPage />} />
    </Routes>,
    { route: `/polls/${id}` },
  );
}

const selectTeam = (rosterId: number) => {
  fireEvent.change(screen.getByRole('combobox', { name: /your team/i }), {
    target: { value: rosterId.toString() },
  });
};

describe('PollPage', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('records a vote for the chosen team and shows it in the turnout', async () => {
    const posted: VoteRequest[] = [];
    let current = mockOpenPollDetail;
    renderPoll(mockOpenPoll.id, {
      get [mockOpenPoll.id]() {
        return current;
      },
    });
    server.use(
      http.post('*/api/polls', async ({ request }) => {
        const vote = (await request.json()) as VoteRequest;
        posted.push(vote);
        current = {
          ...current,
          ballots: [
            ...current.ballots,
            { rosterId: vote.rosterId, votedAt: mockPollNow, changes: 0 },
          ],
        };
        return HttpResponse.json({ votedAt: mockPollNow }, { status: 201 });
      }),
    );

    expect(await screen.findByRole('heading', { name: 'Keeper Bowl re-vote' })).toBeInTheDocument();
    expect(screen.getByText('The proposal fell one vote short in 2026.')).toBeInTheDocument();
    expect(screen.getByText('This vote decides 2027.')).toBeInTheDocument();
    expect(
      screen.getByText(`Open until ${formatPollTime(mockOpenPoll.closesAt)}`),
    ).toBeInTheDocument();
    expect(screen.getByText('Passes with 9 of 12 teams (75%).')).toBeInTheDocument();
    expect(
      screen.getByText(/How each team voted appears when the poll closes/),
    ).toBeInTheDocument();

    const submit = screen.getByRole('button', { name: 'Submit vote' });
    expect(submit).toBeDisabled();
    selectTeam(7);
    const withMajority = screen.getByRole('radio', { name: "I'm with the majority" });
    expect(withMajority).toHaveAccessibleDescription(
      'Joins whichever side has more Yes or No votes. On a tie it counts for neither.',
    );
    fireEvent.click(withMajority);
    expect(submit).toBeDisabled();

    // Two picks at most: the third box locks until one is cleared.
    const weekends = within(
      screen.getByRole('group', { name: 'Which draft weekends work for you?' }),
    );
    fireEvent.click(weekends.getByRole('checkbox', { name: 'August 22' }));
    fireEvent.click(weekends.getByRole('checkbox', { name: 'September 5' }));
    expect(weekends.getByRole('checkbox', { name: 'August 29' })).toBeDisabled();
    expect(submit).toBeEnabled();

    fireEvent.click(submit);
    expect(await screen.findByText(/Vote recorded for/)).toHaveTextContent(
      `Vote recorded for ${teamName(7)}, ${formatPollTime(mockPollNow)}.`,
    );
    expect(posted).toEqual([
      {
        pollId: mockOpenPoll.id,
        rosterId: 7,
        answers: { adopt: ['with-majority'], 'draft-weekend': ['aug-22', 'sep-5'] },
      },
    ]);
    expect(
      await screen.findByRole('heading', { name: 'Who has voted (3 of 12)' }),
    ).toBeInTheDocument();
    expect(window.localStorage.getItem(POLL_TEAM_STORAGE_KEY)).toBe('7');
    expect(screen.getByRole('button', { name: 'Change vote' })).toBeInTheDocument();
  });

  it("shows who has voted, when, and who it's waiting on, without how they voted", async () => {
    window.localStorage.setItem(POLL_TEAM_STORAGE_KEY, '5');
    renderPoll(mockOpenPoll.id, { [mockOpenPoll.id]: mockOpenPollDetail });

    const turnout = within(await screen.findByRole('region', { name: 'Who has voted (2 of 12)' }));
    expect(turnout.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      `${teamName(2)} ${formatPollTime(mockOpenPollDetail.ballots[0].votedAt)}`,
      `${teamName(5)} ${formatPollTime(mockOpenPollDetail.ballots[1].votedAt)} (changed 2 times)`,
    ]);
    expect(turnout.getByText(/Waiting on:/).parentElement).not.toHaveTextContent(teamName(5));

    // The remembered team has voted, so the ballot offers to change it.
    expect(screen.getByRole('combobox', { name: /your team/i })).toHaveValue('5');
    expect(screen.getByRole('status')).toHaveTextContent(
      `${teamName(5)} voted ${formatPollTime(mockOpenPollDetail.ballots[1].votedAt)}. Voting again replaces that vote until the poll closes.`,
    );
    expect(screen.queryByRole('region', { name: /votes so far|results/i })).not.toBeInTheDocument();
  });

  it('keeps the ballot and explains when the vote is refused', async () => {
    renderPoll(mockOpenPoll.id, { [mockOpenPoll.id]: mockOpenPollDetail });
    server.use(
      http.post('*/api/polls', () =>
        HttpResponse.json({ error: 'This poll has closed.' }, { status: 409 }),
      ),
    );
    await screen.findByRole('heading', { name: 'Keeper Bowl re-vote' });
    selectTeam(3);
    fireEvent.click(screen.getByRole('radio', { name: 'Yes' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'August 29' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit vote' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your vote was not recorded: This poll has closed.',
    );
    expect(screen.getByRole('radio', { name: 'Yes' })).toBeChecked();
    expect(window.localStorage.getItem(POLL_TEAM_STORAGE_KEY)).toBeNull();
  });

  it('counts a closed poll under the constitution and lists every team', async () => {
    renderPoll(mockClosedPollDetail.poll.id, {
      [mockClosedPollDetail.poll.id]: mockClosedPollDetail,
    });

    const results = within(await screen.findByRole('region', { name: 'Results' }));
    expect(screen.queryByRole('button', { name: /submit vote/i })).not.toBeInTheDocument();
    expect(results.getByText('Failed: 8-3 effective tally; 9 required')).toBeInTheDocument();
    const rows = results.getAllByRole('listitem').map((item) => item.textContent);
    expect(rows).toContain(
      `I'm with the majority (3) counted as Yes${[9, 10, 11].map(teamName).join(', ')}`,
    );
    expect(rows).toContain(`Did not vote (1)${teamName(12)}`);
    expect(rows).toContain(
      `August 22 (6)Most votes${[1, 2, 4, 6, 9, 11].map(teamName).join(', ')}`,
    );
    expect(rows).toContain(`September 5 (2)${[5, 8].map(teamName).join(', ')}`);
  });

  it('lists the questions of an upcoming poll and says when voting opens', async () => {
    renderPoll(mockUpcomingPollDetail.poll.id, {
      [mockUpcomingPollDetail.poll.id]: mockUpcomingPollDetail,
    });

    expect(
      await screen.findByText(
        `Voting opens ${formatPollTime(mockUpcomingPollDetail.poll.opensAt)}.`,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('listitem')).toHaveTextContent('Which design?');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /who has voted/i })).not.toBeInTheDocument();
  });

  it('keeps a poll open until every team has voted, hiding votes until then', async () => {
    const detail: PollDetailResponse = {
      now: mockPollNow,
      poll: { ...mockOpenEndedPoll, status: 'open' },
      resultsVisible: false,
      ballots: [],
    };
    renderPoll(mockOpenEndedPoll.id, { [mockOpenEndedPoll.id]: detail });

    expect(await screen.findByText('Open until every team has voted')).toBeInTheDocument();
    expect(
      screen.getByText('How each team voted appears once every team has voted.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit vote' })).toBeInTheDocument();
  });

  it('says so when there is no such poll', async () => {
    renderPoll('missing', {});
    expect(
      await screen.findByText('Failed to load the poll: No poll by that name.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All polls' })).toHaveAttribute('href', '/polls');
  });

  it('still confirms the vote when refreshing the turnout fails', async () => {
    let calls = 0;
    renderPoll(mockOpenPoll.id, {
      get [mockOpenPoll.id]() {
        calls += 1;
        if (calls > 1) throw new Error('refresh failed');
        return mockOpenPollDetail;
      },
    });
    server.use(
      http.post('*/api/polls', () => HttpResponse.json({ votedAt: mockPollNow }, { status: 201 })),
    );
    await screen.findByRole('heading', { name: 'Keeper Bowl re-vote' });
    selectTeam(4);
    fireEvent.click(screen.getByRole('radio', { name: 'No' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'August 22' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit vote' }));

    expect(await screen.findByText(/Vote recorded for/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Submit vote' })).toBeEnabled();
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
