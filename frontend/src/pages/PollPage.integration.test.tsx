import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import PollPage from './PollPage';
import { POLL_TEAM_STORAGE_KEY, pollVoteStorageKey } from '../polls/deviceVote';
import { formatPollTime } from '../polls/format';
import type { PollDetailResponse, VoteRequest } from '../polls/types';
import { server } from '../test/server';
import { renderWithRouter } from '../test/testUtils';
import {
  mockClosedPoll,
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

  it('records a vote for the chosen team, remembers it on this device, and updates the count', async () => {
    const posted: VoteRequest[] = [];
    let current = mockOpenPollDetail;
    renderPoll(mockOpenPoll.id, {
      get [mockOpenPoll.id]() {
        return current;
      },
    });
    server.use(
      http.post('*/api/polls', async ({ request }) => {
        posted.push((await request.json()) as VoteRequest);
        current = { ...current, voteCount: current.voteCount + 1 };
        return HttpResponse.json({ votedAt: mockPollNow }, { status: 201 });
      }),
    );

    expect(await screen.findByRole('heading', { name: 'Keeper Bowl re-vote' })).toBeInTheDocument();
    expect(screen.getByText('The proposal fell one vote short in 2026.')).toBeInTheDocument();
    expect(screen.getByText('This vote decides 2027.')).toBeInTheDocument();
    expect(
      screen.getByText(
        `Open until ${formatPollTime(mockOpenPoll.closesAt)}, or until every team has voted`,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Passes with 9 of 12 teams (75%).')).toBeInTheDocument();
    expect(screen.getByText('2 of 12 teams have voted.')).toBeInTheDocument();
    expect(
      screen.getByText(
        `The totals appear when the poll closes: ${formatPollTime(mockOpenPoll.closesAt)}, or once every team has voted.`,
      ),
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
    const answers = { adopt: ['with-majority'], 'draft-weekend': ['aug-22', 'sep-5'] };
    expect(posted).toEqual([{ pollId: mockOpenPoll.id, rosterId: 7, answers }]);
    expect(await screen.findByText('3 of 12 teams have voted.')).toBeInTheDocument();
    expect(window.localStorage.getItem(POLL_TEAM_STORAGE_KEY)).toBe('7');
    expect(
      JSON.parse(window.localStorage.getItem(pollVoteStorageKey(mockOpenPoll.id)) ?? 'null'),
    ).toEqual({ rosterId: 7, votedAt: mockPollNow, answers });
    expect(screen.getByRole('button', { name: 'Change vote' })).toBeInTheDocument();
  });

  it('shows how many teams have voted, never which', async () => {
    window.localStorage.setItem(POLL_TEAM_STORAGE_KEY, '5');
    renderPoll(mockOpenPoll.id, { [mockOpenPoll.id]: mockOpenPollDetail });

    expect(await screen.findByText('2 of 12 teams have voted.')).toBeInTheDocument();
    // The honor system, and why the IP address is kept, are stated up front.
    expect(screen.getByText(/Votes are anonymous/)).toHaveTextContent(
      'Pick your own team: voting is on the honor system. Votes are anonymous to the league: the site shows only how many teams have voted, and the totals once the poll closes. Your IP address is recorded with your vote for auditing purposes.',
    );
    // The remembered team is offered, but nothing says whether it has voted.
    expect(screen.getByRole('combobox', { name: /your team/i })).toHaveValue('5');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit vote' })).toBeInTheDocument();
    expect(screen.queryByText(/waiting on|who has voted/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /votes so far|results/i })).not.toBeInTheDocument();
  });

  it("shows this device's own vote and offers to change it", async () => {
    const votedAt = '2026-12-08T18:30:00.000Z';
    window.localStorage.setItem(
      pollVoteStorageKey(mockOpenPoll.id),
      JSON.stringify({
        rosterId: 5,
        votedAt,
        answers: { adopt: ['no'], 'draft-weekend': ['aug-29'] },
      }),
    );
    renderPoll(mockOpenPoll.id, { [mockOpenPoll.id]: mockOpenPollDetail });

    expect(await screen.findByRole('status')).toHaveTextContent(
      `You voted from this device as ${teamName(5)}, ${formatPollTime(votedAt)}. Voting again replaces that vote until the poll closes.`,
    );
    expect(screen.getByRole('combobox', { name: /your team/i })).toHaveValue('5');
    expect(screen.getByRole('radio', { name: 'No' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'August 29' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Change vote' })).toBeEnabled();

    selectTeam(6);
    expect(screen.getByRole('button', { name: 'Submit vote' })).toBeEnabled();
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
    expect(window.localStorage.getItem(pollVoteStorageKey(mockOpenPoll.id))).toBeNull();
  });

  it('counts a closed poll under the constitution in totals, naming no team', async () => {
    renderPoll(mockClosedPollDetail.poll.id, {
      [mockClosedPollDetail.poll.id]: mockClosedPollDetail,
    });

    const region = await screen.findByRole('region', { name: 'Results' });
    const results = within(region);
    expect(screen.queryByRole('button', { name: /submit vote/i })).not.toBeInTheDocument();
    expect(screen.getByText('11 of 12 teams have voted.')).toBeInTheDocument();
    expect(results.getByText('Failed: 8-3 effective tally; 9 required')).toBeInTheDocument();
    expect(results.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Yes: 5 teams',
      'No: 3 teams',
      "I'm with the majority: 3 teams (counted as Yes)",
      'Did not vote: 1 team',
      'August 22: 6 teamsMost votes',
      'August 29: 4 teams',
      'September 5: 2 teams',
      'Did not vote: 1 team',
    ]);
    for (const team of teams) expect(region).not.toHaveTextContent(team.teamName);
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
    expect(screen.queryByText(/teams? (has|have) voted/)).not.toBeInTheDocument();
  });

  it('keeps a poll without a closing time open until every team has voted', async () => {
    const detail: PollDetailResponse = {
      now: mockPollNow,
      poll: { ...mockOpenEndedPoll, status: 'open' },
      voteCount: 11,
      results: null,
    };
    renderPoll(mockOpenEndedPoll.id, { [mockOpenEndedPoll.id]: detail });

    expect(await screen.findByText('Open until every team has voted')).toBeInTheDocument();
    // The count never says which team is missing.
    expect(screen.getByText('11 of 12 teams have voted.')).toBeInTheDocument();
    expect(screen.getByText('The totals appear once every team has voted.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit vote' })).toBeInTheDocument();
  });

  it('shows when a poll closed itself and its totals once every team has voted', async () => {
    const closedAt = '2026-12-08T19:42:00.000Z';
    const detail: PollDetailResponse = {
      now: mockPollNow,
      poll: { ...mockOpenEndedPoll, status: 'closed', closedAt },
      voteCount: 12,
      results: { adopt: { yes: 9, no: 2, 'with-majority': 1 } },
    };
    renderPoll(mockOpenEndedPoll.id, { [mockOpenEndedPoll.id]: detail });

    expect(await screen.findByText(`Closed ${formatPollTime(closedAt)}`)).toBeInTheDocument();
    const results = within(screen.getByRole('region', { name: 'Results' }));
    expect(results.getByText('Passed 10-2 (9 needed)')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /submit vote|change vote/i }),
    ).not.toBeInTheDocument();
  });

  it('renders and submits a question whose id shares a name with a built-in object property', async () => {
    const poll = {
      ...mockOpenPoll,
      id: 'built-ins',
      questions: [
        {
          id: 'constructor',
          type: 'choice' as const,
          prompt: 'Pick one',
          options: [
            { id: 'tostring', label: 'First' },
            { id: 'valueof', label: 'Second' },
          ],
        },
      ],
    };
    const posted: VoteRequest[] = [];
    renderPoll(poll.id, {
      [poll.id]: { ...mockOpenPollDetail, poll: { ...poll, status: 'open' } },
    });
    server.use(
      http.post('*/api/polls', async ({ request }) => {
        posted.push((await request.json()) as VoteRequest);
        return HttpResponse.json({ votedAt: mockPollNow }, { status: 201 });
      }),
    );

    const submit = await screen.findByRole('button', { name: 'Submit vote' });
    selectTeam(3);
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'First' }));
    fireEvent.click(submit);
    expect(await screen.findByText(/Vote recorded for/)).toBeInTheDocument();
    expect(posted).toEqual([
      { pollId: poll.id, rosterId: 3, answers: { constructor: ['tostring'] } },
    ]);
  });

  it('shows the ballot when an upcoming poll reaches its opening time', async () => {
    // Opens 100ms after the server's clock; the next fetch finds it open.
    const opensAt = new Date(Date.parse(mockPollNow) + 100).toISOString();
    const upcoming: PollDetailResponse = {
      ...mockOpenPollDetail,
      poll: { ...mockOpenPoll, opensAt, status: 'upcoming' },
    };
    let fetches = 0;
    renderPoll(mockOpenPoll.id, {
      get [mockOpenPoll.id]() {
        fetches += 1;
        const open: PollDetailResponse = {
          ...upcoming,
          poll: { ...upcoming.poll, status: 'open' },
        };
        return fetches === 1 ? upcoming : open;
      },
    });

    expect(await screen.findByText(/^Voting opens/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit vote' })).not.toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Submit vote' }, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(fetches).toBe(2);
  });

  it('shows a closed poll, and why the vote was refused, after the server refuses it', async () => {
    let fetches = 0;
    renderPoll(mockOpenPoll.id, {
      get [mockOpenPoll.id]() {
        fetches += 1;
        return fetches === 1
          ? mockOpenPollDetail
          : {
              ...mockClosedPollDetail,
              poll: { ...mockClosedPollDetail.poll, id: mockOpenPoll.id },
            };
      },
    });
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

    expect(await screen.findByRole('region', { name: 'Results' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your vote was not recorded: This poll has closed.',
    );
    expect(screen.queryByRole('button', { name: 'Submit vote' })).not.toBeInTheDocument();
    expect(fetches).toBe(2);
  });

  it('refreshes when the tab comes back into view, at most every 30 seconds', async () => {
    let fetches = 0;
    renderPoll(mockOpenPoll.id, {
      get [mockOpenPoll.id]() {
        fetches += 1;
        return { ...mockOpenPollDetail, voteCount: fetches === 1 ? 2 : 5 };
      },
    });
    expect(await screen.findByText('2 of 12 teams have voted.')).toBeInTheDocument();

    // Right after loading, coming back does not fetch again.
    fireEvent.focus(window);
    expect(fetches).toBe(1);

    const later = Date.now() + 31_000;
    jest.spyOn(Date, 'now').mockReturnValue(later);
    fireEvent.focus(window);
    expect(await screen.findByText('5 of 12 teams have voted.')).toBeInTheDocument();
    expect(fetches).toBe(2);
    jest.restoreAllMocks();
  });

  it('keeps the newer poll state when an older refresh returns last', async () => {
    // From Codex's reproducer (T-008): a return-to-tab GET is still in flight
    // when a vote is refused and the page fetches the closed poll. The older
    // GET's open poll arrives last and must not bring the ballot back.
    let gets = 0;
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const closed: PollDetailResponse = {
      ...mockClosedPollDetail,
      poll: { ...mockClosedPollDetail.poll, id: mockOpenPoll.id },
    };
    server.use(
      http.get('*/api/polls', async () => {
        gets += 1;
        if (gets === 2) {
          await held;
          return HttpResponse.json(mockOpenPollDetail);
        }
        return HttpResponse.json(gets === 1 ? mockOpenPollDetail : closed);
      }),
      http.post('*/api/polls', () =>
        HttpResponse.json({ error: 'This poll has closed.' }, { status: 409 }),
      ),
    );
    renderWithRouter(
      <Routes>
        <Route path="/polls/:pollId" element={<PollPage />} />
      </Routes>,
      { route: `/polls/${mockOpenPoll.id}` },
    );
    try {
      await screen.findByRole('heading', { name: 'Keeper Bowl re-vote' });
      jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 31_000);
      fireEvent.focus(window);
      await waitFor(() => {
        expect(gets).toBe(2);
      });
      selectTeam(3);
      fireEvent.click(screen.getByRole('radio', { name: 'Yes' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'August 29' }));
      fireEvent.click(screen.getByRole('button', { name: 'Submit vote' }));
      expect(await screen.findByRole('region', { name: 'Results' })).toBeInTheDocument();

      await act(async () => {
        release();
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(screen.queryByRole('button', { name: 'Submit vote' })).not.toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'Results' })).toBeInTheDocument();
    } finally {
      release();
      jest.restoreAllMocks();
    }
  });

  it('does not refresh a closed poll when the tab comes back', async () => {
    let fetches = 0;
    renderPoll(mockClosedPollDetail.poll.id, {
      get [mockClosedPollDetail.poll.id]() {
        fetches += 1;
        return mockClosedPollDetail;
      },
    });
    expect(await screen.findByRole('region', { name: 'Results' })).toBeInTheDocument();
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 31_000);
    fireEvent.focus(window);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fetches).toBe(1);
    jest.restoreAllMocks();
  });

  it("shows this device's vote, read only, once the poll has closed", async () => {
    window.localStorage.setItem(
      pollVoteStorageKey(mockClosedPoll.id),
      JSON.stringify({
        rosterId: 7,
        votedAt: '2026-08-05T18:00:00.000Z',
        answers: { adopt: ['with-majority'], 'draft-weekend': ['aug-22', 'sep-5'] },
      }),
    );
    renderPoll(mockClosedPoll.id, { [mockClosedPoll.id]: mockClosedPollDetail });

    const mine = within(await screen.findByRole('region', { name: 'Your vote from this device' }));
    expect(mine.getByText(/^As /)).toHaveTextContent(
      `As ${teamName(7)}, ${formatPollTime('2026-08-05T18:00:00.000Z')}. If your team voted again from another device before the poll closed, that vote counted instead.`,
    );
    expect(mine.getByText("I'm with the majority")).toBeInTheDocument();
    expect(mine.getByText('August 22, September 5')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /your team/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /submit vote|change vote/i }),
    ).not.toBeInTheDocument();
  });

  it('says when this device voted after a poll that a PR closed retroactively', async () => {
    window.localStorage.setItem(
      pollVoteStorageKey(mockClosedPoll.id),
      JSON.stringify({
        rosterId: 7,
        // After closesAt, 2026-08-09T04:00:00Z.
        votedAt: '2026-08-09T05:00:00.000Z',
        answers: { adopt: ['yes'], 'draft-weekend': ['aug-29'] },
      }),
    );
    renderPoll(mockClosedPoll.id, { [mockClosedPoll.id]: mockClosedPollDetail });

    const mine = within(await screen.findByRole('region', { name: 'Your vote from this device' }));
    expect(
      mine.getByText(/It came in after the poll closed, so it was not counted\.$/),
    ).toBeInTheDocument();
  });

  it('shows no receipt for a closed poll this device did not vote in', async () => {
    renderPoll(mockClosedPoll.id, { [mockClosedPoll.id]: mockClosedPollDetail });
    expect(await screen.findByRole('region', { name: 'Results' })).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Your vote from this device' }),
    ).not.toBeInTheDocument();
  });

  it('says so when there is no such poll', async () => {
    renderPoll('missing', {});
    expect(
      await screen.findByText('Failed to load the poll: No poll by that name.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All polls' })).toHaveAttribute('href', '/polls');
  });

  it('still confirms the vote when refreshing the count fails', async () => {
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
    // Submitting is over: the device remembers the vote, so the button offers to change it.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Change vote' })).toBeEnabled();
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
