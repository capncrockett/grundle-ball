import type { ESPNCompetition, ESPNScoreboard } from '../api/espn';
import type { SleeperMatchup, SleeperPlayer, SleeperPlayerProjection } from '../api/sleeper';
import type { ScoreForecast } from './seasonSimulation';
import { isScoreEdited, scoreFor } from './sleeperTransforms';

export type GrundleLiveWeek = {
  week: number;
  updatedAt: number;
  byRoster: ReadonlyMap<number, ScoreForecast>;
};

const GAME_SECONDS = 3600;
const QUARTER_SECONDS = GAME_SECONDS / 4;
const NFL_TEAMS = 32;

const nflTeam = (team: string): string => {
  if (team === 'JAC') return 'JAX';
  if (team === 'WSH') return 'WAS';
  return team === 'LA' ? 'LAR' : team;
};

function secondsLeft(status: ESPNCompetition['status']): number | null {
  if (status.type.completed) return 0;
  if (status.type.state === 'pre') return GAME_SECONDS;
  const { clock, period } = status;
  if (status.type.state !== 'in' || clock == null || period == null || period < 1) return null;
  // Sleeper's projection runs through regulation. Live scores still update in overtime.
  return Math.min(GAME_SECONDS, Math.max(0, (4 - period) * QUARTER_SECONDS + clock));
}

export function readWeekClocks(scoreboard: ESPNScoreboard, season: number, week: number) {
  if (scoreboard.season?.year !== season || scoreboard.week?.number !== week) return null;

  const byTeam = new Map<string, { seconds: number | null; final: boolean }>();
  let started = false;
  for (const { competitions } of scoreboard.events) {
    for (const { competitors, status } of competitions) {
      if (status.type.state === 'in' || status.type.completed) started = true;
      for (const { team } of competitors) {
        byTeam.set(nflTeam(team.abbreviation), {
          seconds: secondsLeft(status),
          final: status.type.completed,
        });
      }
    }
  }
  for (const team of scoreboard.week.teamsOnBye ?? []) {
    byTeam.set(nflTeam(team.abbreviation), { seconds: 0, final: true });
  }

  return {
    byTeam,
    started,
    final: byTeam.size === NFL_TEAMS && [...byTeam.values()].every((game) => game.final),
  };
}

type WeekClocks = NonNullable<ReturnType<typeof readWeekClocks>>;

function scoreProjection(
  stats: SleeperPlayerProjection['stats'],
  scoring: Readonly<Record<string, number>>,
): number | null {
  let points = 0;
  let hasScoringStat = false;
  for (const [stat, value] of Object.entries(stats)) {
    const weight = scoring[stat];
    if (weight && typeof value === 'number' && Number.isFinite(value)) {
      points += value * weight;
      hasScoringStat = true;
    }
  }
  return hasScoringStat ? points : null;
}

// The Sleeper web app blends its pregame projection with the player's scoring pace.
// A D/ST can lose its initial points/yards-allowed credit, so blend its actual
// and pregame scores directly without extrapolating the pace.
function expectedFinish(current: number, projected: number, seconds: number, defense: boolean) {
  if (seconds === 0) return current;
  if (seconds === GAME_SECONDS) return projected;
  const remaining = seconds / GAME_SECONDS;
  const earned = current * (1 - remaining);
  if (defense) return earned + projected * remaining;

  const pace = Math.max(0, current) * remaining ** 2;
  return earned + pace + Math.max(projected, current) * remaining;
}

function forecastFor(matchup: SleeperMatchup, clocks: WeekClocks, context: WeekProjectionInputs) {
  const current = scoreFor(matchup);
  if (!Number.isFinite(current)) return null;
  if (clocks.final || isScoreEdited(matchup)) return { mean: current, sd: 0 };
  if (!Array.isArray(matchup.starters) || !matchup.starters.length) return null;

  let projected = current;
  let unfinished = false;
  for (const [slot, id] of matchup.starters.entries()) {
    if (!id || id === '0') continue;
    const row = context.projections.get(id);
    const player = context.players?.[id];
    const position = row?.player?.position ?? player?.position;
    const team =
      row?.team ??
      row?.player?.team ??
      player?.team ??
      (clocks.byTeam.has(nflTeam(id)) ? id : null);
    const injuryStatus = row?.player?.injury_status ?? player?.injury_status;
    if (injuryStatus === 'Out' || injuryStatus === 'IR') continue;
    const game = team ? clocks.byTeam.get(nflTeam(team)) : undefined;
    if (!game || game.seconds == null) return null;
    if (game.final) continue;

    const actual = matchup.starters_points?.[slot] ?? matchup.players_points?.[id];
    const expected = row?.stats ? scoreProjection(row.stats, context.scoring) : null;
    if (expected === null || actual == null || !Number.isFinite(actual)) return null;

    unfinished = true;
    projected +=
      expectedFinish(actual, expected, game.seconds, position === 'DEF' || id === team) - actual;
  }
  if (!unfinished) return { mean: current, sd: 0 };
  // This is the team-score spread behind Sleeper's displayed matchup percentages.
  const fractionLeft = projected > 0 ? (projected - current) / projected : 0;
  const variance = (projected - current) ** 2 / (1 + 10 * fractionLeft);
  return {
    mean: projected,
    sd: Math.sqrt(variance > 0 && Number.isFinite(variance) ? variance : 0.1),
  };
}

type WeekProjectionInputs = {
  projections: ReadonlyMap<string, SleeperPlayerProjection>;
  scoring: Readonly<Record<string, number>>;
  players?: Readonly<Record<string, SleeperPlayer>>;
};

/** A live week is usable only when every scheduled roster has a score range. */
export function projectGrundleWeek(
  matchups: SleeperMatchup[],
  rosterIds: readonly number[],
  clocks: WeekClocks,
  context: WeekProjectionInputs,
): ReadonlyMap<number, ScoreForecast> | null {
  const rows = new Map(matchups.map((row) => [row.roster_id, row]));
  if (rows.size !== rosterIds.length || rows.size !== matchups.length) return null;

  const forecasts = new Map<number, ScoreForecast>();
  for (const id of rosterIds) {
    const row = rows.get(id);
    const forecast = row && forecastFor(row, clocks, context);
    if (!forecast) return null;
    forecasts.set(id, forecast);
  }
  return forecasts;
}
