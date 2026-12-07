import type { ESPNScoreboard } from '../api/espn';
import type { SleeperMatchup, SleeperPlayerProjection } from '../api/sleeper';
import { projectGrundleWeek, readWeekClocks } from './grundleLiveWeek';

const competition = (teams: string[], final: boolean) => ({
  competitors: teams.map((abbreviation) => ({ team: { abbreviation, displayName: abbreviation } })),
  status: {
    period: final ? 4 : 2,
    clock: 0,
    type: {
      name: final ? 'STATUS_FINAL' : 'STATUS_IN_PROGRESS',
      state: final ? 'post' : 'in',
      completed: final,
    },
  },
});

const scoreboard: ESPNScoreboard = {
  season: { year: 2026 },
  week: { number: 14, teamsOnBye: [{ abbreviation: 'PHI' }] },
  events: [
    { competitions: [competition(['KC', 'LV'], false)] },
    { competitions: [competition(['JAX', 'WAS'], true)] },
  ],
};

const rows: SleeperMatchup[] = [
  {
    roster_id: 1,
    matchup_id: 1,
    points: 18,
    starters: ['qb', 'KC', '0', 'bye'],
    players: ['qb', 'KC', 'bye'],
    starters_points: [8, 10, 0, 0],
  },
  {
    roster_id: 2,
    matchup_id: 1,
    points: 12,
    starters: ['idp'],
    players: ['idp'],
  },
];

const projections = new Map<string, SleeperPlayerProjection>([
  ['qb', { player_id: 'qb', team: 'LV', stats: { pass_yd: 300, pass_td: 2, pts_ppr: 30 } }],
  ['KC', { player_id: 'KC', team: 'KC', stats: { sack: 2, pts_allow_0: 0 } }],
  ['bye', { player_id: 'bye', team: 'PHI', stats: {} }],
]);

const scoring = { pass_yd: 0.04, pass_td: 4, sack: 1, pts_allow_0: 5 };
const players = {
  idp: { player_id: 'idp', first_name: '', last_name: '', position: 'LB', team: 'JAC' },
};

describe('live Grundle score ranges', () => {
  const clocks = readWeekClocks(scoreboard, 2026, 14);
  if (!clocks) throw new Error('Expected Week 14 clocks');

  it('rejects clocks from another year or week', () => {
    expect(readWeekClocks(scoreboard, 2027, 14)).toBeNull();
    expect(readWeekClocks(scoreboard, 2026, 13)).toBeNull();
  });

  it('adds unfinished scoring to actual points and keeps settled scores fixed', () => {
    const result = projectGrundleWeek(rows, [1, 2], clocks, { projections, scoring, players });

    // At halftime the QB projects from 8 to 16 and the D/ST drops from 10 to 6.
    expect(result?.get(1)?.mean).toBe(22);
    expect(result?.get(1)?.sd).toBeGreaterThan(0);
    // Finished players and bye players do not need a weekly projection.
    expect(result?.get(2)).toEqual({ mean: 12, sd: 0 });
  });

  it('credits a pending IDP using league scoring instead of generic PPR points', () => {
    const second = {
      ...rows[1],
      points: 1,
      starters_points: [1],
    };
    const pendingProjections = new Map(projections).set('idp', {
      player_id: 'idp',
      team: 'KC',
      stats: { idp_tkl_solo: 7, idp_sack: 0.5, pts_ppr: 17 },
    });
    const result = projectGrundleWeek([rows[0], second], [1, 2], clocks, {
      projections: pendingProjections,
      scoring: { ...scoring, idp_tkl_solo: 1, idp_sack: 3 },
    });
    expect(result?.get(2)?.mean).toBeCloseTo(5);
  });

  it('honors commissioner overrides and rejects incomplete live data', () => {
    const incomplete = { projections: new Map(), scoring, players };
    expect(projectGrundleWeek(rows, [1, 2], clocks, incomplete)).toBeNull();
    expect(
      projectGrundleWeek(
        [{ ...rows[0], custom_points: 0 }, rows[1]],
        [1, 2],
        clocks,
        incomplete,
      )?.get(1),
    ).toEqual({ mean: 0, sd: 0 });
    expect(projectGrundleWeek([rows[0]], [1, 2], clocks, { projections, scoring })).toBeNull();
  });
});
