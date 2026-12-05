import { act, fireEvent, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import PlayoffsPage from './PlayoffsPage';
import { renderWithRouter } from '../test/testUtils';
import { server } from '../test/server';
import { errorHandlers } from '../test/mocks/handlers';
import * as sleeperApi from '../api/sleeper';
import type { SleeperMatchup } from '../api/sleeper';
import {
  mockSleeperLeague,
  mockSleeperRosters,
  mockSleeperRostersAfter,
  mockPlayoffWinnersBracket,
  mockPlayoffLosersBracket,
} from '../test/fixtures/sleeper';

const SLEEPER_BASE = 'https://api.sleeper.app/v1';

// The default fixtures stand at 13 of 14 regular-season games. This finishes the season.
const finishRegularSeason = () => {
  server.use(
    http.get(`${SLEEPER_BASE}/league/:leagueId/rosters`, () =>
      HttpResponse.json(mockSleeperRostersAfter(14)),
    ),
  );
};

describe('PlayoffsPage', () => {
  it('opens on If Today, holding Live until Sleeper records the final week', async () => {
    renderWithRouter(<PlayoffsPage />);

    expect(
      await screen.findByRole('heading', { name: 'Projected Championship Bracket' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'If Today' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('Bubble Watch')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Live Playoffs' }));
    // Sleeper's bracket already exists (the fixtures publish one), but it only
    // mirrors the standings until Week 14 is final, so Live shows a notice instead.
    expect(screen.getByTestId('playoffs-not-live')).toHaveTextContent(
      'The playoffs go live once Week 14 is officially final on Sleeper. Until then, If Today shows the bracket as if the season ended today.',
    );
    expect(screen.queryByRole('heading', { name: 'Championship Bracket' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Consolation Bracket' })).not.toBeInTheDocument();

    fireEvent.click(
      within(screen.getByTestId('playoffs-not-live')).getByRole('button', { name: 'If Today' }),
    );
    expect(
      screen.getByRole('heading', { name: 'Projected Championship Bracket' }),
    ).toBeInTheDocument();
  });

  it('renders the preview while the optional race schedule is pending', async () => {
    let resolveSchedule!: (value: SleeperMatchup[]) => void;
    const schedule = new Promise<SleeperMatchup[]>((resolve) => {
      resolveSchedule = resolve;
    });
    const matchupsSpy = jest
      .spyOn(sleeperApi, 'getLeagueMatchupsForWeek')
      .mockReturnValue(schedule);
    const view = renderWithRouter(<PlayoffsPage />);

    try {
      expect(
        await screen.findByRole('heading', { name: 'Projected Championship Bracket' }),
      ).toBeInTheDocument();
      expect(matchupsSpy).toHaveBeenCalled();
      expect(screen.getByText('Bubble Watch')).toBeInTheDocument();
    } finally {
      view.unmount();
      await act(async () => {
        resolveSchedule([]);
        await schedule;
      });
      matchupsSpy.mockRestore();
    }
  });

  it('opens on Live once the regular season is final, mirroring Sleeper directly', async () => {
    finishRegularSeason();
    renderWithRouter(<PlayoffsPage />);

    expect(await screen.findByRole('heading', { name: /^playoffs$/i })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: /championship bracket/i }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: /consolation bracket/i }),
    ).toBeInTheDocument();

    // Round 1 shows a resolved real team.
    expect(await screen.findByText(/The Dudes From Cocoon/i)).toBeInTheDocument();
    // Round 2 shows a real team (bye) alongside an unresolved placeholder side.
    expect((await screen.findAllByText(/Big Ol' TDs/i)).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(/^TBD$/i)).length).toBeGreaterThan(0);
    expect(await screen.findByText(/Decides 5th \/ 6th/i)).toBeInTheDocument();
    expect(await screen.findByText(/Decides 7th \/ 8th/i)).toBeInTheDocument();
    expect(await screen.findByText(/Decides 9th \/ 10th/i)).toBeInTheDocument();
    expect(await screen.findByText(/Decides 11th \/ 12th/i)).toBeInTheDocument();
    expect(screen.queryByText(/Decides 11th \/ 12th.*Week 16/i)).not.toBeInTheDocument();
    expect(screen.getAllByTestId('sleeper-bracket-grid')).toHaveLength(2);
    expect(screen.getAllByText('Week 15')).toHaveLength(2);
    expect(screen.getAllByText('Finals')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Live Playoffs' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByTestId('playoffs-not-live')).not.toBeInTheDocument();
  });

  it('switches to the preview and back without replacing official results', async () => {
    finishRegularSeason();
    renderWithRouter(<PlayoffsPage />);
    await screen.findByRole('heading', { name: 'Championship Bracket' });
    fireEvent.click(screen.getByRole('button', { name: 'If Today' }));
    // The default fixtures lack completed scores, so odds stay hidden.
    expect(screen.queryByTestId('race-odds')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Projected Championship Bracket' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Consolation Bracket' })).not.toBeInTheDocument();
    expect(screen.queryByText(/^TBD$/)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Projected Toilet Bowl' })).toBeInTheDocument();
    expect(screen.getByTestId('projected-last-place')).toHaveTextContent(
      'Projected King (Last Place):',
    );
    expect(screen.getByText(/Decides 11th \/ 12th/)).toBeInTheDocument();
    expect(screen.getByText(/Decides 7th \/ 8th/)).toBeInTheDocument();
    expect(screen.queryByText('Outside the Playoffs')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Live Playoffs' }));
    expect(screen.getByRole('heading', { name: 'Consolation Bracket' })).toBeInTheDocument();
    expect(screen.getAllByText(/^TBD$/).length).toBeGreaterThan(0);
  });

  it('adds simulated odds to Bubble Watch and Bye Chase once scores and the schedule load', async () => {
    const pairs = [
      [1, 2],
      [3, 4],
      [5, 6],
      [7, 8],
      [9, 10],
      [11, 12],
    ];
    const weekRows = (points: (rosterId: number) => number): SleeperMatchup[] =>
      pairs.flatMap(([a, b], index) =>
        [a, b].map((rosterId) => ({
          roster_id: rosterId,
          matchup_id: index + 1,
          points: points(rosterId),
          starters: [],
          players: [],
        })),
      );
    const matchupsSpy = jest
      .spyOn(sleeperApi, 'getLeagueMatchupsForWeek')
      .mockImplementation((_, week) =>
        Promise.resolve(week === 14 ? weekRows(() => 0) : weekRows((id) => 140 - id * 4)),
      );

    try {
      renderWithRouter(<PlayoffsPage />);

      const odds = await screen.findAllByTestId('race-odds');
      expect(odds.map((line) => line.textContent)).toEqual([
        expect.stringMatching(/^Playoff odds: .+ (100%|0%|>99%|<1%|\d+%)/),
        expect.stringMatching(/^Bye odds: .+ (100%|0%|>99%|<1%|\d+%)/),
      ]);
      expect(screen.getAllByText(/share of 10,000 simulated finishes/i)).toHaveLength(2);
    } finally {
      matchupsSpy.mockRestore();
    }
  });

  it('keeps the preview available when the published bracket fails', async () => {
    finishRegularSeason();
    server.use(
      http.get(
        `${SLEEPER_BASE}/league/:leagueId/winners_bracket`,
        () => new HttpResponse(null, { status: 500 }),
      ),
    );
    renderWithRouter(<PlayoffsPage />);
    await screen.findByText(/Sleeper bracket data is unavailable/);
    fireEvent.click(screen.getByRole('button', { name: 'If Today' }));
    expect(
      screen.getByRole('heading', { name: 'Projected Championship Bracket' }),
    ).toBeInTheDocument();
  });

  it('keeps live and preview brackets when NFL state fails, without race claims', async () => {
    finishRegularSeason();
    server.use(
      http.get(`${SLEEPER_BASE}/state/nfl`, () => new HttpResponse(null, { status: 500 })),
    );
    renderWithRouter(<PlayoffsPage />);
    await screen.findByRole('heading', { name: 'Championship Bracket' });
    fireEvent.click(screen.getByRole('button', { name: 'If Today' }));
    expect(screen.getByText(/Race updates are unavailable/)).toBeInTheDocument();
    expect(screen.queryByText('Bubble Watch')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Projected Championship Bracket' }),
    ).toBeInTheDocument();
  });

  it('gates race claims before week three', async () => {
    server.use(
      http.get(`${SLEEPER_BASE}/state/nfl`, () =>
        HttpResponse.json({ season: mockSleeperLeague.season, week: 2 }),
      ),
    );
    renderWithRouter(<PlayoffsPage />);
    expect(
      await screen.findByRole('heading', { name: 'Projected Championship Bracket' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Bubble Watch')).not.toBeInTheDocument();
  });

  it('keeps Sleeper preseason bracket seeds off Live', async () => {
    const preseasonRosters = mockSleeperRosters.map((roster) => ({
      ...roster,
      settings: {
        ...roster.settings,
        wins: 0,
        losses: 0,
        ties: 0,
        fpts: 0,
        fpts_decimal: 0,
        fpts_against: 0,
        fpts_against_decimal: 0,
      },
    }));
    server.use(
      http.get(`${SLEEPER_BASE}/league/:leagueId`, () =>
        HttpResponse.json({
          ...mockSleeperLeague,
          season: '2026',
          status: 'pre_draft',
          settings: { playoff_week_start: 15, playoff_teams: 6 },
        }),
      ),
      http.get(`${SLEEPER_BASE}/league/:leagueId/rosters`, () =>
        HttpResponse.json(preseasonRosters),
      ),
      http.get(`${SLEEPER_BASE}/league/:leagueId/winners_bracket`, () =>
        HttpResponse.json(mockPlayoffWinnersBracket),
      ),
      http.get(`${SLEEPER_BASE}/league/:leagueId/losers_bracket`, () =>
        HttpResponse.json(mockPlayoffLosersBracket),
      ),
    );

    renderWithRouter(<PlayoffsPage />);

    expect(await screen.findByText(/once regular-season games/)).toBeInTheDocument();
    expect(screen.queryByText('Bubble Watch')).not.toBeInTheDocument();
    expect(screen.queryByText(/^Seed \d+$/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Live Playoffs' }));
    expect(screen.getByTestId('playoffs-not-live')).toHaveTextContent(
      /Week 14 is officially final/,
    );
    expect(screen.queryByRole('heading', { name: 'Championship Bracket' })).not.toBeInTheDocument();
  });

  it('shows a placeholder when the season is final but Sleeper has no bracket yet', async () => {
    server.use(
      // Playoffs start in Week 16 here, so a final regular season is 15 games.
      http.get(`${SLEEPER_BASE}/league/:leagueId/rosters`, () =>
        HttpResponse.json(mockSleeperRostersAfter(15)),
      ),
      http.get(`${SLEEPER_BASE}/league/:leagueId`, () =>
        HttpResponse.json({
          ...mockSleeperLeague,
          settings: { playoff_week_start: 16, playoff_teams: 6 },
        }),
      ),
      http.get(`${SLEEPER_BASE}/league/:leagueId/winners_bracket`, () => HttpResponse.json([])),
      http.get(`${SLEEPER_BASE}/league/:leagueId/losers_bracket`, () => HttpResponse.json([])),
    );

    renderWithRouter(<PlayoffsPage />);

    expect(await screen.findByTestId('playoffs-not-started')).toBeInTheDocument();
    expect(screen.getByTestId('playoffs-not-started')).toHaveTextContent(
      /begin the bracket in Week 16/i,
    );
  });

  it('falls back to the default playoff week when Sleeper reports an unconfigured 0', async () => {
    // Some Sleeper leagues report
    // `playoff_week_start: 0` rather than omitting the field entirely when
    // their commissioner hasn't configured it. `0` is still a `number`, so
    // it must be treated the same as "not configured" instead of literally
    // producing "Week 0".
    finishRegularSeason();
    server.use(
      http.get(`${SLEEPER_BASE}/league/:leagueId`, () =>
        HttpResponse.json({
          ...mockSleeperLeague,
          settings: { playoff_week_start: 0, playoff_teams: 6 },
        }),
      ),
      http.get(`${SLEEPER_BASE}/league/:leagueId/winners_bracket`, () => HttpResponse.json([])),
      http.get(`${SLEEPER_BASE}/league/:leagueId/losers_bracket`, () => HttpResponse.json([])),
    );

    renderWithRouter(<PlayoffsPage />);

    expect(await screen.findByTestId('playoffs-not-started')).toHaveTextContent(
      /begin the bracket in Week 15/i,
    );
  });

  it('shows error message when data fails to load', async () => {
    server.use(...errorHandlers);

    renderWithRouter(<PlayoffsPage />);

    expect(await screen.findByText(/Failed to load the playoff bracket/i)).toBeInTheDocument();
  });
});
