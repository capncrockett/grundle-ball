import { act, render, screen, waitFor, within } from '@testing-library/react';
import { StandingsPage } from './StandingsPage';
import {
  mockSleeperLeague,
  mockSleeperRosters,
  mockSleeperRostersAfter,
  mockSleeperUsers,
} from '../test/fixtures/sleeper';
import * as sleeperApi from '../api/sleeper';
import * as espnApi from '../api/espn';
import type { ESPNScoreboard } from '../api/espn';
import * as matchupHistory from '../data/matchupHistory';
import type { StoredMatchup } from '../data/matchupHistoryTypes';
import { MIN_GAMES_FOR_INSIGHTS } from './standingsInsights';
import { LEAGUE_ID } from '../config/league';

describe('StandingsPage', () => {
  let leagueSpy: jest.SpyInstance;
  let usersSpy: jest.SpyInstance;
  let rostersSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    leagueSpy = jest.spyOn(sleeperApi, 'getLeague').mockResolvedValue(mockSleeperLeague);
    usersSpy = jest.spyOn(sleeperApi, 'getLeagueUsers').mockResolvedValue(mockSleeperUsers);
    rostersSpy = jest.spyOn(sleeperApi, 'getLeagueRosters').mockResolvedValue(mockSleeperRosters);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders standings table with seeds', async () => {
    render(<StandingsPage />);

    expect(await screen.findByText(/Toughest Schedule/i)).toBeInTheDocument();
    const rows = await screen.findAllByRole('row');
    const row = rows.find((candidate) => within(candidate).queryByText(/Big Ol' TDs/i));
    expect(row).toBeInTheDocument();
    expect(row).toHaveTextContent(/\b1\b/);
  });

  it('requests stored history for the active Sleeper league and season', async () => {
    const historySpy = jest.spyOn(matchupHistory, 'getStoredMatchups');

    render(<StandingsPage />);

    expect(await screen.findByText(/Toughest Schedule/i)).toBeInTheDocument();
    expect(historySpy).toHaveBeenCalledWith({
      leagueId: mockSleeperLeague.league_id,
      season: mockSleeperLeague.season,
    });
  });

  it('renders insight chips with fixture data', async () => {
    render(<StandingsPage />);

    const notes = await screen.findByRole('list', { name: 'Standings notes' });
    const toughestChip = within(notes).getByText('Team Twelve').closest('[title]');
    expect(toughestChip).toHaveAttribute(
      'title',
      expect.stringMatching(/Team Twelve is eating 130\.8 PA per week \(league avg 118\.4\)/i),
    );

    const easiestChip = within(notes).getByText("Big Ol' TDs").closest('[title]');
    expect(easiestChip).toHaveAttribute(
      'title',
      expect.stringMatching(/Big Ol' TDs sees only 107\.7 PA per week/i),
    );
  });

  it('flags stat-correction risk when a small margin flip changes seeding', async () => {
    const closeMatchups: StoredMatchup[] = [
      {
        leagueId: 'test_league',
        season: '2025',
        week: 1,
        team: "Big Ol' TDs",
        opponent: 'Kitchen Chubbards',
        pointsFor: 110,
        pointsAgainst: 107,
        margin: 3,
        finished: true,
      },
      {
        leagueId: 'test_league',
        season: '2025',
        week: 1,
        team: 'Kitchen Chubbards',
        opponent: "Big Ol' TDs",
        pointsFor: 107,
        pointsAgainst: 110,
        margin: -3,
        finished: true,
      },
    ];

    jest.spyOn(matchupHistory, 'getStoredMatchups').mockReturnValue(closeMatchups);

    const tightRosters = [
      {
        ...mockSleeperRosters[0],
        settings: {
          ...mockSleeperRosters[0].settings,
          wins: 8,
          losses: 5,
          ties: 0,
          fpts: 1400,
          fpts_decimal: 0,
          fpts_against: 1200,
          fpts_against_decimal: 0,
        },
        division_id: 1,
      },
      {
        ...mockSleeperRosters[5],
        settings: {
          ...mockSleeperRosters[5].settings,
          wins: 7,
          losses: 6,
          ties: 0,
          fpts: 1390,
          fpts_decimal: 0,
          fpts_against: 1210,
          fpts_against_decimal: 0,
        },
        division_id: 1,
      },
      {
        ...mockSleeperRosters[1],
        settings: {
          ...mockSleeperRosters[1].settings,
          wins: 6,
          losses: 7,
          ties: 0,
          fpts: 1300,
          fpts_decimal: 0,
          fpts_against: 1250,
          fpts_against_decimal: 0,
        },
        division_id: 1,
      },
      {
        ...mockSleeperRosters[2],
        settings: {
          ...mockSleeperRosters[2].settings,
          wins: 5,
          losses: 8,
          ties: 0,
          fpts: 1290,
          fpts_decimal: 0,
          fpts_against: 1260,
          fpts_against_decimal: 0,
        },
        division_id: 1,
      },
    ];
    rostersSpy.mockResolvedValueOnce(tightRosters);

    render(<StandingsPage />);

    const tables = await screen.findAllByRole('table');
    const standingsTable = tables.find((table) =>
      within(table).queryByRole('columnheader', { name: /^Seed$/i }),
    );
    expect(standingsTable).toBeDefined();
    if (!standingsTable) return;

    const rows = within(standingsTable).getAllByRole('row');
    const row = rows.find((candidate) => within(candidate).queryByText(/Big Ol' TDs/i));
    expect(row).toBeDefined();
    if (row instanceof HTMLElement) {
      expect(within(row).getAllByText(/sc/).length).toBeGreaterThan(0);
    }

    const other = rows.find((candidate) => within(candidate).queryByText(/Glaurung & Foes/i));
    if (other instanceof HTMLElement) {
      expect(within(other).queryByText(/sc/)).toBeNull();
    }
  });

  it('shows empty state when no teams', async () => {
    rostersSpy.mockResolvedValueOnce([]);
    usersSpy.mockResolvedValueOnce([]);

    render(<StandingsPage />);

    expect(await screen.findByText(/No teams found/i)).toBeInTheDocument();
  });

  it('surfaces API errors', async () => {
    leagueSpy.mockRejectedValueOnce(new Error('boom'));

    render(<StandingsPage />);

    expect(await screen.findByText(/Failed to load standings/i)).toBeInTheDocument();
  });

  it('hides insights before any games are played', async () => {
    const zeroed = mockSleeperRosters.map((roster, index) => ({
      ...roster,
      division_id: undefined,
      settings: {
        ...roster.settings,
        division: (index % 3) + 1,
        wins: 0,
        losses: 0,
        ties: 0,
        fpts: 0,
        fpts_decimal: 0,
        fpts_against: 0,
        fpts_against_decimal: 0,
      },
    }));
    leagueSpy.mockResolvedValueOnce({
      ...mockSleeperLeague,
      status: 'pre_draft',
      season: '2026',
      season_type: 'pre',
      metadata: {
        division_1: 'D1',
        division_2: 'D2',
        division_3: 'D3',
      },
    });
    rostersSpy.mockResolvedValueOnce(zeroed);

    render(<StandingsPage />);

    const preseason = await screen.findByTestId('division-preseason');
    expect(preseason).toHaveTextContent(/2026 Preseason Divisions/i);
    expect(preseason).toHaveTextContent(/Division assignments are live/i);
    expect(screen.queryByText(/Toughest Schedule/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Easiest Schedule/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/did not return division assignments/i)).not.toBeInTheDocument();
    expect(within(preseason).getByRole('heading', { name: 'D1' })).toBeInTheDocument();
    expect(within(preseason).getByRole('heading', { name: 'D2' })).toBeInTheDocument();
    expect(within(preseason).getByRole('heading', { name: 'D3' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /^Seed$/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Standings Glossary/i)).not.toBeInTheDocument();
  });

  it('computes a full-season best/worst range when Sleeper reports an unconfigured 0 for playoff_week_start', async () => {
    // Some Sleeper leagues report
    // `playoff_week_start: 0` rather than omitting the field when their
    // commissioner hasn't configured it. `0` is still a `number`, so it must
    // be treated the same as "not configured" (14-week season), not taken
    // literally as "1 week remaining."
    leagueSpy.mockResolvedValueOnce({
      ...mockSleeperLeague,
      settings: { playoff_week_start: 0 },
    });
    const earlyWeek = mockSleeperRosters.map((roster) => ({
      ...roster,
      settings: { ...roster.settings, wins: 2, losses: 0, ties: 0 },
    }));
    rostersSpy.mockResolvedValueOnce(earlyWeek);

    render(<StandingsPage />);

    const rows = await screen.findAllByRole('row');
    const dataRows = rows.filter((row) => within(row).queryAllByRole('cell').length > 0);
    expect(dataRows.length).toBe(mockSleeperRosters.length);
    // With every roster tied 2-0, a correctly-computed 12-games-remaining
    // season puts every team's best/worst seed range at the full 1-12 span.
    // A `playoff_week_start: 0` bug that reads as "1-week season" would
    // instead collapse every row to its current, already-decided seed.
    dataRows.forEach((row) => {
      expect(row).toHaveTextContent('1-12');
    });
  });

  describe('best/worst ranges from the remaining schedule', () => {
    // One week left. "5 Fingers 2 Ur Face" (Alpha, 8-5) trails three teams;
    // the two 7-6 Beta teams play each other, so only one of them can catch it.
    const winsByRoster: Record<number, number> = {
      1: 11,
      2: 9,
      3: 10,
      4: 7,
      5: 8,
      6: 7,
      7: 4,
      8: 5,
      9: 3,
      10: 3,
      11: 2,
      12: 1,
    };
    const finalWeekPairs = [
      [4, 6],
      [1, 2],
      [5, 7],
      [3, 8],
      [9, 10],
      [11, 12],
    ];
    const finalWeekMatchups = finalWeekPairs.flatMap(([a, b], index) =>
      [a, b].map((rosterId) => ({
        roster_id: rosterId,
        matchup_id: index + 1,
        points: 0,
        starters: [],
        players: [],
      })),
    );

    const cellInColumn = (row: HTMLElement, header: RegExp) => {
      const table = row.closest('table');
      if (!table) throw new Error('Row is not in a table');
      const index = within(table)
        .getAllByRole('columnheader')
        .findIndex((cell) => header.test(cell.textContent));
      return within(row).getAllByRole('cell')[index];
    };

    const findBestWorstCell = async (teamName: string) => {
      const rows = await screen.findAllByRole('row');
      const row = rows.find((candidate) => within(candidate).queryByText(teamName));
      if (!(row instanceof HTMLElement)) throw new Error(`No row for ${teamName}`);
      return { row, cell: cellInColumn(row, /^B\/W$/) };
    };

    beforeEach(() => {
      rostersSpy.mockResolvedValue(
        mockSleeperRosters.map((roster) => ({
          ...roster,
          settings: {
            ...roster.settings,
            wins: winsByRoster[roster.roster_id],
            losses: 13 - winsByRoster[roster.roster_id],
            ties: 0,
          },
        })),
      );
    });

    it('rules out results the schedule makes impossible', async () => {
      const matchupsSpy = jest
        .spyOn(sleeperApi, 'getLeagueMatchupsForWeek')
        .mockResolvedValue(finalWeekMatchups);

      render(<StandingsPage />);

      const { row, cell } = await findBestWorstCell('5 Fingers 2 Ur Face');
      expect(matchupsSpy).toHaveBeenCalledWith(LEAGUE_ID, 14);
      // Even with a loss, at most one of the two 7-6 teams catches it: no worse than 5th.
      await waitFor(() => {
        expect(cell).toHaveTextContent('3-5');
      });
      expect(within(row).getByTitle('Clinched Playoffs')).toBeInTheDocument();
    });

    it('renders conservative bounds before the optional schedule responds, then refines them', async () => {
      let resolveSchedule!: (value: typeof finalWeekMatchups) => void;
      const schedule = new Promise<typeof finalWeekMatchups>((resolve) => {
        resolveSchedule = resolve;
      });
      const matchupsSpy = jest
        .spyOn(sleeperApi, 'getLeagueMatchupsForWeek')
        .mockReturnValue(schedule);
      const view = render(<StandingsPage />);

      try {
        const { row, cell } = await findBestWorstCell('5 Fingers 2 Ur Face');
        expect(matchupsSpy).toHaveBeenCalledWith(LEAGUE_ID, 14);
        expect(cell).toHaveTextContent('3-7');
        expect(within(row).queryByTitle('Clinched Playoffs')).not.toBeInTheDocument();

        await act(async () => {
          resolveSchedule(finalWeekMatchups);
          await schedule;
        });

        expect(cell).toHaveTextContent('3-5');
        expect(within(row).getByTitle('Clinched Playoffs')).toBeInTheDocument();
      } finally {
        view.unmount();
        await act(async () => {
          resolveSchedule(finalWeekMatchups);
          await schedule;
        });
      }
    });

    // Weeks 1-13 are complete; each roster scores a steady weekly total.
    const completedWeekMatchups = finalWeekPairs.flatMap(([a, b], index) =>
      [a, b].map((rosterId) => ({
        roster_id: rosterId,
        matchup_id: index + 1,
        points: 95 + rosterId * 2,
        starters: [],
        players: [],
      })),
    );
    const outlookLabel = async (teamName: string) => {
      const bar = await screen.findByRole('button', {
        name: (name) => name.startsWith(`${teamName} outlook:`),
      });
      return bar.getAttribute('aria-label');
    };

    it("shows each team's outlook bar once scores and the schedule load", async () => {
      const matchupsSpy = jest
        .spyOn(sleeperApi, 'getLeagueMatchupsForWeek')
        .mockImplementation((_, week) =>
          Promise.resolve(week === 14 ? finalWeekMatchups : completedWeekMatchups),
        );

      render(<StandingsPage />);

      expect(await screen.findByRole('columnheader', { name: /^Outlook$/i })).toBeInTheDocument();
      expect(screen.queryByRole('columnheader', { name: /^Playoffs$/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('columnheader', { name: /^Bye$/i })).not.toBeInTheDocument();
      const key = within(screen.getByRole('list', { name: 'Outlook key' }));
      expect(key.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'Outlook',
        'Bye seeds 1-2',
        'Playoffs seeds 3-5',
        '6th Seed most PF of the rest',
        'Toilet Bowl seeds 7-12',
      ]);
      expect(
        await screen.findByText(/simulated finishes to the regular season/i),
      ).toHaveTextContent(
        'by where each team lands: Bye (seeds 1-2), Playoffs (seeds 3-5), 6th Seed (most PF of the rest), or Toilet Bowl (seeds 7-12).',
      );
      expect(matchupsSpy).toHaveBeenCalledWith(LEAGUE_ID, 1);
      expect(matchupsSpy).toHaveBeenCalledWith(LEAGUE_ID, 13);

      // Clinched a playoff spot (B-W 3-5) but can no longer reach a bye seed.
      expect(await outlookLabel('5 Fingers 2 Ur Face')).toBe(
        '5 Fingers 2 Ur Face outlook: Bye 0%, Playoffs 100%, 6th Seed 0%, Toilet Bowl 0%. Top 6 100%.',
      );

      // Clinched its division, one of the two bye seeds in this fixture.
      expect(await outlookLabel("Big Ol' TDs")).toBe(
        "Big Ol' TDs outlook: Bye 100%, Playoffs 0%, 6th Seed 0%, Toilet Bowl 0%. Top 6 100%.",
      );

      // The race for the 6th seed: whichever of these two misses seeds 4-5 by
      // record still gets in on points for, so each is all but in either way.
      expect(await outlookLabel('Kitchen Chubbards')).toBe(
        'Kitchen Chubbards outlook: Bye 0%, Playoffs 76%, 6th Seed 24%, Toilet Bowl <1%. Top 6 >99%.',
      );
      expect(await outlookLabel("There Goes Nabers' Hood")).toBe(
        "There Goes Nabers' Hood outlook: Bye 0%, Playoffs 24%, 6th Seed 76%, Toilet Bowl <1%. Top 6 >99%.",
      );

      expect(await outlookLabel('Team Twelve')).toMatch(/Top 6 (<1%|\d+%)\.$/);
    });

    it('refreshes live odds and falls back to season odds on a feed error', async () => {
      leagueSpy.mockResolvedValue({ ...mockSleeperLeague, scoring_settings: { pass_yd: 0.04 } });
      const liveMatchups = finalWeekMatchups.map((row) => ({
        ...row,
        points: row.roster_id === 6 ? 200 : 80,
        starters: [String(row.roster_id)],
        starters_points: [row.roster_id === 6 ? 200 : 80],
      }));
      const matchups = jest
        .spyOn(sleeperApi, 'getLeagueMatchupsForWeek')
        .mockImplementation((_, week) =>
          Promise.resolve(week === 14 ? liveMatchups : completedWeekMatchups),
        );
      const scoreboard: ESPNScoreboard = {
        season: { year: 2025 },
        week: { number: 14 },
        events: [
          {
            competitions: [
              {
                competitors: ['KC', 'LV'].map((abbreviation) => ({
                  team: { abbreviation, displayName: abbreviation },
                })),
                status: {
                  period: 2,
                  clock: 0,
                  type: { name: 'STATUS_IN_PROGRESS', state: 'in', completed: false },
                },
              },
            ],
          },
        ],
      };
      const scoreboardSpy = jest.spyOn(espnApi, 'getESPNScoreboard').mockResolvedValue(scoreboard);
      const projectionsSpy = jest.spyOn(sleeperApi, 'getPlayerProjections').mockResolvedValue(
        liveMatchups.map(({ roster_id: id }) => ({
          player_id: String(id),
          team: 'KC',
          stats: { pass_yd: 2000 },
        })),
      );
      render(<StandingsPage />);

      expect(await screen.findByText(/Live estimate · Week 14/)).toBeInTheDocument();
      expect(await outlookLabel('Kitchen Chubbards')).toMatch(/Playoffs >99%/);
      const newScore = liveMatchups.find((row) => row.roster_id === 4);
      if (!newScore) throw new Error('Expected a Week 14 opponent');
      newScore.points = 350;
      newScore.starters_points = [350];
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await waitFor(async () => {
        expect(await outlookLabel('Kitchen Chubbards')).not.toMatch(/Playoffs >99%/);
      });
      expect(matchups).toHaveBeenCalledWith(LEAGUE_ID, 14);
      expect(projectionsSpy).toHaveBeenCalledTimes(1);

      scoreboardSpy.mockRejectedValue(new Error('Unavailable'));
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await waitFor(() => {
        expect(screen.queryByText(/Live estimate · Week 14/)).not.toBeInTheDocument();
      });
      expect(await outlookLabel('Kitchen Chubbards')).toMatch(/Playoffs 76%/);

      // The score feed can settle before Sleeper updates the standings. Once the
      // records post, the page reloads those official results and retires live odds.
      rostersSpy.mockResolvedValue(mockSleeperRostersAfter(14));
      const nflTeams =
        'ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS'.split(
          ' ',
        );
      const events = Array.from({ length: 16 }, (_, index) => ({
        competitions: [
          {
            competitors: nflTeams.slice(index * 2, index * 2 + 2).map((abbreviation) => ({
              team: { abbreviation, displayName: abbreviation },
            })),
            status: { type: { name: 'STATUS_FINAL', state: 'post', completed: true } },
          },
        ],
      }));
      scoreboardSpy.mockResolvedValue({ ...scoreboard, events });
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await waitFor(() => {
        expect(screen.queryByRole('columnheader', { name: 'Outlook' })).not.toBeInTheDocument();
      });
      expect(await screen.findByRole('table', { name: 'Standings' })).toBeInTheDocument();
    });

    it('withholds odds but keeps refined ranges when completed scores fail', async () => {
      jest
        .spyOn(sleeperApi, 'getLeagueMatchupsForWeek')
        .mockImplementation((_, week) =>
          week === 14
            ? Promise.resolve(finalWeekMatchups)
            : Promise.reject(new Error('Sleeper unavailable')),
        );

      render(<StandingsPage />);

      expect(await screen.findByText(/odds are unavailable/i)).toBeInTheDocument();
      const { row, cell } = await findBestWorstCell('5 Fingers 2 Ur Face');
      expect(cell).toHaveTextContent('3-5');
      expect(cellInColumn(row, /^Outlook$/)).toHaveTextContent(/^-$/);
      expect(screen.queryAllByRole('button', { name: /outlook:/ })).toHaveLength(0);
      expect(screen.queryByText(/simulated finishes/i)).not.toBeInTheDocument();
    });

    it('falls back to the schedule-free bound when the schedule is unavailable', async () => {
      jest
        .spyOn(sleeperApi, 'getLeagueMatchupsForWeek')
        .mockRejectedValue(new Error('Sleeper unavailable'));

      render(<StandingsPage />);

      const { row, cell } = await findBestWorstCell('5 Fingers 2 Ur Face');
      // Without pairings, both 7-6 teams could win, so the playoff spot is not clinched.
      expect(cell).toHaveTextContent('3-7');
      expect(within(row).queryByTitle('Clinched Playoffs')).not.toBeInTheDocument();
    });
  });

  it('hides the division warning and grouping for a league with no divisions configured', async () => {
    const divisionless = mockSleeperRosters.map((roster) => ({
      ...roster,
      division_id: undefined,
      division: undefined,
    }));
    rostersSpy.mockResolvedValueOnce(divisionless);

    render(<StandingsPage />);

    expect(await screen.findByText(/Toughest Schedule/i)).toBeInTheDocument();
    expect(screen.queryByText(/did not return division assignments/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /^Division$/i })).not.toBeInTheDocument();
  });

  it('shows preseason rosters (not a division grouping) for a divisionless league', async () => {
    const divisionlessZeroed = mockSleeperRosters.map((roster) => ({
      ...roster,
      division_id: undefined,
      division: undefined,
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
    leagueSpy.mockResolvedValueOnce({
      ...mockSleeperLeague,
      status: 'pre_draft',
      season: '2026',
      season_type: 'pre',
      metadata: undefined,
    });
    rostersSpy.mockResolvedValueOnce(divisionlessZeroed);

    render(<StandingsPage />);

    const preseason = await screen.findByTestId('division-preseason');
    expect(preseason).toHaveTextContent(/2026 Preseason Rosters/i);
    expect(preseason).toHaveTextContent(/does not use divisions/i);
    expect(screen.queryByText(/did not return division assignments/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'D1' })).not.toBeInTheDocument();
    expect(within(preseason).getByText(/Big Ol' TDs/i)).toBeInTheDocument();
  });

  it('shows a waiting message instead of a division-data warning during early weeks', async () => {
    const earlyWeek = mockSleeperRosters.map((roster) => ({
      ...roster,
      settings: {
        ...roster.settings,
        wins: MIN_GAMES_FOR_INSIGHTS - 1,
        losses: 0,
        ties: 0,
      },
    }));
    rostersSpy.mockResolvedValueOnce(earlyWeek);

    render(<StandingsPage />);

    expect(
      await screen.findAllByText(
        new RegExp(`Waiting until week ${MIN_GAMES_FOR_INSIGHTS.toString()} to generate insights`),
      ),
    ).toHaveLength(1);
    expect(screen.queryByText(/did not return division assignments/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Toughest schedule/i)).not.toBeInTheDocument();
  });
});
