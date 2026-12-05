import { playoffOutlookSegments, playoffOutlookTotal } from './outlookSegments';

const bandsOf = (format: Parameters<typeof playoffOutlookSegments>[0]) =>
  playoffOutlookSegments(format).map(({ key, label, band }) => ({ key, label, ...band }));

const SIXTH_SEED = { label: '6th Seed', detail: 'most PF of the rest' };

describe('playoffOutlookSegments', () => {
  it('splits the Grundle League into Bye 1-2, Playoffs 3-5, the 6th seed, and Toilet Bowl 7-12', () => {
    const segments = playoffOutlookSegments({
      teamCount: 12,
      playoffTeams: 6,
      byeSeeds: 2,
      outLabel: 'Toilet Bowl',
      lastSeed: SIXTH_SEED,
    });
    expect(segments.map(({ key, label, band }) => ({ key, label, ...band }))).toEqual([
      { key: 'bye', label: 'Bye', first: 1, last: 2 },
      { key: 'playoffs', label: 'Playoffs', first: 3, last: 5 },
      { key: 'last-seed', label: '6th Seed', first: 6, last: 6 },
      { key: 'out', label: 'Toilet Bowl', first: 7, last: 12 },
    ]);
    expect(segments[2].detail).toBe('most PF of the rest');
    // Every segment gets its own color.
    expect(new Set(segments.map((segment) => segment.color)).size).toBe(4);
  });

  it('keeps seeds 3-6 together without a last-seed split', () => {
    expect(
      bandsOf({ teamCount: 12, playoffTeams: 6, byeSeeds: 2, outLabel: 'Toilet Bowl' }),
    ).toEqual([
      { key: 'bye', label: 'Bye', first: 1, last: 2 },
      { key: 'playoffs', label: 'Playoffs', first: 3, last: 6 },
      { key: 'out', label: 'Toilet Bowl', first: 7, last: 12 },
    ]);
  });

  it('drops an empty Playoffs band when the last seed is the only non-bye spot', () => {
    expect(
      bandsOf({
        teamCount: 8,
        playoffTeams: 3,
        byeSeeds: 2,
        outLabel: 'Consolation',
        lastSeed: SIXTH_SEED,
      }),
    ).toEqual([
      { key: 'bye', label: 'Bye', first: 1, last: 2 },
      { key: 'last-seed', label: '6th Seed', first: 3, last: 3 },
      { key: 'out', label: 'Consolation', first: 4, last: 8 },
    ]);
  });

  it('splits 14 teams into Bye 1-2, Playoffs 3-6, and Consolation 7-14', () => {
    expect(
      bandsOf({ teamCount: 14, playoffTeams: 6, byeSeeds: 2, outLabel: 'Consolation' }),
    ).toEqual([
      { key: 'bye', label: 'Bye', first: 1, last: 2 },
      { key: 'playoffs', label: 'Playoffs', first: 3, last: 6 },
      { key: 'out', label: 'Consolation', first: 7, last: 14 },
    ]);
  });

  it('leaves out empty bands when a league has no byes or no non-playoff teams', () => {
    expect(
      bandsOf({ teamCount: 12, playoffTeams: 4, byeSeeds: 0, outLabel: 'Consolation' }),
    ).toEqual([
      { key: 'playoffs', label: 'Playoffs', first: 1, last: 4 },
      { key: 'out', label: 'Consolation', first: 5, last: 12 },
    ]);
    expect(
      bandsOf({ teamCount: 6, playoffTeams: 6, byeSeeds: 2, outLabel: 'Consolation' }),
    ).toEqual([
      { key: 'bye', label: 'Bye', first: 1, last: 2 },
      { key: 'playoffs', label: 'Playoffs', first: 3, last: 6 },
    ]);
  });
});

describe('playoffOutlookTotal', () => {
  it('names the playoff field', () => {
    expect(playoffOutlookTotal(6)).toEqual({ label: 'Top 6', band: { first: 1, last: 6 } });
  });
});
