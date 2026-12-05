import { render, screen, within } from '@testing-library/react';
import GrundleBowlStandingsPage from './GrundleBowlStandingsPage';
import {
  mockSleeperLeague,
  mockSleeperRosters,
  mockSleeperRostersAfter,
  mockSleeperUsers,
} from '../test/fixtures/sleeper';
import * as sleeperApi from '../api/sleeper';

// The Standings page's one-week-left scenario (see StandingsPage.integration.test.tsx),
// read under the Keeper Bowl proposal.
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
const pairs = [
  [4, 6],
  [1, 2],
  [5, 7],
  [3, 8],
  [9, 10],
  [11, 12],
];
const weekOf = (points: (rosterId: number) => number) =>
  pairs.flatMap(([a, b], index) =>
    [a, b].map((rosterId) => ({
      roster_id: rosterId,
      matchup_id: index + 1,
      points: points(rosterId),
      starters: [],
      players: [],
    })),
  );

const rowFor = (teamName: string) => {
  const row = screen
    .getAllByRole('row')
    .find((candidate) => within(candidate).queryByText(teamName, { exact: true }));
  if (!(row instanceof HTMLElement)) throw new Error(`No row for ${teamName}`);
  return row;
};

const cellInColumn = (row: HTMLElement, header: string) => {
  const table = row.closest('table');
  if (!table) throw new Error('Row is not in a table');
  const index = within(table)
    .getAllByRole('columnheader')
    .findIndex((cell) => cell.textContent === header);
  return within(row).getAllByRole('cell')[index];
};

const outlookLabel = async (teamName: string) =>
  (
    await screen.findByRole('button', {
      name: (name) => name.startsWith(`${teamName} outlook:`),
    })
  ).getAttribute('aria-label');

describe('GrundleBowlStandingsPage', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(sleeperApi, 'getLeague').mockResolvedValue(mockSleeperLeague);
    jest.spyOn(sleeperApi, 'getLeagueUsers').mockResolvedValue(mockSleeperUsers);
    jest.spyOn(sleeperApi, 'getLeagueRosters').mockResolvedValue(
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
    jest
      .spyOn(sleeperApi, 'getLeagueMatchupsForWeek')
      .mockImplementation((_, week) =>
        Promise.resolve(week === 14 ? weekOf(() => 0) : weekOf((id) => 95 + id * 2)),
      );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('explains what each seed plays for under the proposal', async () => {
    render(<GrundleBowlStandingsPage />);

    expect(
      await screen.findByRole('heading', { name: 'Grundle Bowl Standings' }),
    ).toBeInTheDocument();
    const paths = within(screen.getByRole('region', { name: 'What each seed plays for' }));
    expect(paths.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Seeds 1-2: Bye into Champ Bowl Round 2.',
      'Seeds 3-6: Champ Round 1. Winners advance; losers drop into the Keeper Bowl instead of going home.',
      'Seeds 7-10: Toilet Round 1. Winners climb into the Keeper Bowl; losers stay in the Toilet Bowl.',
      'Seeds 11-12: Bye in the Toilet Bowl.',
    ]);
    expect(
      paths.getByText(
        'The Keeper Bowl champion finishes 5th and earns one extra keeper next season.',
      ),
    ).toBeInTheDocument();
  });

  it("shows where each seed starts and each team's outlook by starting spot", async () => {
    render(<GrundleBowlStandingsPage />);

    const key = within(await screen.findByRole('list', { name: 'Outlook key' }));
    expect(key.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Outlook',
      'Champ Bye seeds 1-2',
      'Champ Round 1 seeds 3-5',
      '6th Seed most PF of the rest',
      'Toilet Round 1 seeds 7-10',
      'Toilet Bye seeds 11-12',
    ]);

    // The same simulation as Standings, split by where each finish would start.
    expect(await outlookLabel("Big Ol' TDs")).toBe(
      "Big Ol' TDs outlook: Champ Bye 100%, Champ Round 1 0%, 6th Seed 0%, Toilet Round 1 0%, Toilet Bye 0%. Champ Bowl 100%.",
    );
    expect(await outlookLabel('Kitchen Chubbards')).toBe(
      'Kitchen Chubbards outlook: Champ Bye 0%, Champ Round 1 76%, 6th Seed 24%, Toilet Round 1 <1%, Toilet Bye 0%. Champ Bowl >99%.',
    );

    // Starting spots come from the current seeds and the Beta bracket template.
    const seedOf = (teamName: string) => Number(cellInColumn(rowFor(teamName), 'Seed').textContent);
    const teamAtSeed = (seed: number) => {
      const row = screen
        .getAllByRole('row')
        .find((candidate) => candidate.querySelector('td')?.textContent === String(seed));
      if (!row) throw new Error(`No row for seed ${seed.toString()}`);
      return row;
    };
    expect(cellInColumn(teamAtSeed(1), 'Starts In')).toHaveTextContent(/^Champ Bowl bye$/);
    const seedSix = within(teamAtSeed(6)).getAllByRole('cell')[1].textContent;
    expect(cellInColumn(teamAtSeed(3), 'Starts In')).toHaveTextContent(
      `Champ Round 1vs #6 ${seedSix}`,
    );
    const seedTen = within(teamAtSeed(10)).getAllByRole('cell')[1].textContent;
    expect(cellInColumn(teamAtSeed(7), 'Starts In')).toHaveTextContent(
      `Toilet Round 1vs #10 ${seedTen}`,
    );
    expect(cellInColumn(teamAtSeed(12), 'Starts In')).toHaveTextContent(/^Toilet Bowl bye$/);
    expect(seedOf("Big Ol' TDs")).toBeLessThanOrEqual(2);

    expect(await screen.findByText(/simulated finishes to the regular season/i)).toHaveTextContent(
      'by where each team would start: Champ Bye (seeds 1-2), Champ Round 1 (seeds 3-5), 6th Seed (most PF of the rest), Toilet Round 1 (seeds 7-10), or Toilet Bye (seeds 11-12).',
    );
  });

  it('drops the Outlook column once the regular season is final', async () => {
    jest.spyOn(sleeperApi, 'getLeagueRosters').mockResolvedValue(mockSleeperRostersAfter(14));
    render(<GrundleBowlStandingsPage />);

    expect(await screen.findByRole('columnheader', { name: 'Starts In' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Outlook' })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Outlook key' })).not.toBeInTheDocument();
  });

  it('waits for games before showing seeds', async () => {
    jest.spyOn(sleeperApi, 'getLeagueRosters').mockResolvedValue(
      mockSleeperRosters.map((roster) => ({
        ...roster,
        settings: { ...roster.settings, wins: 0, losses: 0, ties: 0 },
      })),
    );
    render(<GrundleBowlStandingsPage />);

    expect(
      await screen.findByText('Seeds appear once regular-season games have been played.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('surfaces API errors', async () => {
    jest.spyOn(sleeperApi, 'getLeague').mockRejectedValue(new Error('Sleeper is down'));
    render(<GrundleBowlStandingsPage />);

    expect(
      await screen.findByText('Failed to load the standings: Sleeper is down'),
    ).toBeInTheDocument();
  });
});
