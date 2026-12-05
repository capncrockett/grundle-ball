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

const STANDINGS_COLUMNS = [
  'Seed',
  'Team',
  'Outlook',
  'Division',
  'B/W',
  'Owner',
  'Record',
  'Points For',
  'Points Against',
  'Avg PF/Week',
  'PA/PF',
];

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

  it("is the Standings table, with each team's outlook split by starting spot", async () => {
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

    // The columns are the Standings page's own.
    const table = screen.getByRole('table', { name: 'Grundle Bowl standings' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(STANDINGS_COLUMNS);

    expect(await screen.findByText(/simulated finishes to the regular season/i)).toHaveTextContent(
      'by where each team lands: Champ Bye (seeds 1-2), Champ Round 1 (seeds 3-5), 6th Seed (most PF of the rest), Toilet Round 1 (seeds 7-10), or Toilet Bye (seeds 11-12). Tap a bar for the exact numbers and the overall playoff odds (Champ Bowl).',
    );
  });

  it('names a clinch a Champ Bowl spot, since every seed plays on in the proposal', async () => {
    render(<GrundleBowlStandingsPage />);

    const table = await screen.findByRole('table', { name: 'Grundle Bowl standings' });
    const leader = within(table)
      .getAllByRole('row')
      .find((row) => within(row).queryByText("Big Ol' TDs", { exact: true }));
    if (!leader) throw new Error("No row for Big Ol' TDs");
    expect(within(leader).getByTitle('Clinched a Champ Bowl spot')).toHaveTextContent('x');
    expect(screen.queryByTitle('Clinched Playoffs')).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toContain(
      'x - Clinched a Champ Bowl spot',
    );
    expect(screen.queryByText(/Clinched Playoffs/)).not.toBeInTheDocument();
  });

  it('drops the Outlook column once the regular season is final', async () => {
    jest.spyOn(sleeperApi, 'getLeagueRosters').mockResolvedValue(mockSleeperRostersAfter(14));
    render(<GrundleBowlStandingsPage />);

    const table = await screen.findByRole('table', { name: 'Grundle Bowl standings' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(STANDINGS_COLUMNS.filter((column) => column !== 'Outlook'));
    expect(screen.queryByRole('list', { name: 'Outlook key' })).not.toBeInTheDocument();
  });

  it('shows the preseason divisions before games are played, as Standings does', async () => {
    jest.spyOn(sleeperApi, 'getLeagueRosters').mockResolvedValue(
      mockSleeperRosters.map((roster) => ({
        ...roster,
        settings: { ...roster.settings, wins: 0, losses: 0, ties: 0 },
      })),
    );
    render(<GrundleBowlStandingsPage />);

    expect(await screen.findByTestId('division-preseason')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'What each seed plays for' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('surfaces API errors', async () => {
    jest.spyOn(sleeperApi, 'getLeague').mockRejectedValue(new Error('Sleeper is down'));
    render(<GrundleBowlStandingsPage />);

    expect(
      await screen.findByText('Failed to load standings: Sleeper is down'),
    ).toBeInTheDocument();
  });
});
