import { useEffect, useState } from 'react';
import { getESPNScoreboard } from '../api/espn';
import {
  getAllPlayers,
  getLeagueMatchupsForWeek,
  getLeagueRosters,
  getPlayerProjections,
  type SleeperLeague,
  type SleeperPlayer,
  type SleeperPlayerProjection,
} from '../api/sleeper';
import type { Team } from '../models/fantasy';
import { gamesPlayed, regularSeasonWeeksFor } from './grundleSeedRanges';
import { projectGrundleWeek, readWeekClocks, type GrundleLiveWeek } from './grundleLiveWeek';

const REFRESH_MS = 30_000;
const PROJECTION_TTL_MS = 10 * 60_000;

type LiveUpdate = { league: SleeperLeague; teams: readonly Team[]; data: GrundleLiveWeek };

export function useGrundleLiveWeek(
  league: SleeperLeague | null,
  teams: readonly Team[],
  onWeekPosted: () => void,
): GrundleLiveWeek | null {
  const [update, setUpdate] = useState<LiveUpdate | null>(null);
  const completed = teams.length ? gamesPlayed(teams[0]) : 0;
  const week = completed + 1;
  const enabled =
    league?.status === 'in_season' &&
    league.season_type === 'regular' &&
    teams.length === league.total_rosters &&
    completed > 0 &&
    week <= regularSeasonWeeksFor(league) &&
    teams.every((team) => gamesPlayed(team) === completed);

  useEffect(() => {
    if (!enabled) return;
    const activeLeague = league;
    const { league_id: leagueId, scoring_settings: scoring } = league;
    const season = Number(league.season);
    const ids = teams.map((team) => team.sleeperRosterId);
    let disposed = false;
    let running = false;
    const isDisposed = () => disposed;
    const isVisible = () => !document.hidden;
    let timer: number | undefined;
    let players: Record<string, SleeperPlayer> | undefined;
    let projections: { loadedAt: number; rows: Map<string, SleeperPlayerProjection> } | undefined;

    async function refresh() {
      if (isDisposed() || running || !isVisible()) return;
      running = true;
      try {
        const [matchups, scoreboard] = await Promise.all([
          getLeagueMatchupsForWeek(leagueId, week),
          getESPNScoreboard(week, 2, season),
        ]);
        if (isDisposed()) return;
        const clocks = readWeekClocks(scoreboard, season, week);
        if (!clocks?.started) {
          setUpdate(null);
          return;
        }

        if (clocks.final) {
          const rosters = await getLeagueRosters(leagueId);
          if (isDisposed()) return;
          const posted = new Set(
            rosters
              .filter(
                ({ settings }) =>
                  (settings.wins ?? 0) + (settings.losses ?? 0) + (settings.ties ?? 0) >= week,
              )
              .map((roster) => roster.roster_id),
          );
          if (ids.every((id) => posted.has(id))) {
            disposed = true;
            onWeekPosted();
            return;
          }
        } else {
          if (!projections || Date.now() - projections.loadedAt >= PROJECTION_TTL_MS) {
            const rows = await getPlayerProjections(season, week);
            if (isDisposed()) return;
            projections = {
              loadedAt: Date.now(),
              rows: new Map(rows.map((row) => [row.player_id, row])),
            };
          }

          const projectionRows = projections.rows;
          const needsPlayers = matchups.some((row) =>
            row.starters.some((id) => {
              const projection = projectionRows.get(id);
              return id && id !== '0' && !projection?.team && !projection?.player?.team;
            }),
          );
          if (!players && needsPlayers) players = await getAllPlayers();
        }

        if (isDisposed()) return;
        const byRoster = projectGrundleWeek(matchups, ids, clocks, {
          projections: projections?.rows ?? new Map(),
          scoring,
          players,
        });
        setUpdate(
          byRoster
            ? { league: activeLeague, teams, data: { week, byRoster, updatedAt: Date.now() } }
            : null,
        );
      } catch {
        // The completed-week simulation remains usable when a live feed fails.
        if (!isDisposed()) setUpdate(null);
      } finally {
        running = false;
        if (!isDisposed() && isVisible())
          timer = window.setTimeout(() => void refresh(), REFRESH_MS);
      }
    }

    function onVisibilityChange() {
      window.clearTimeout(timer);
      if (isVisible()) void refresh();
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    void refresh();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled, league, teams, week, onWeekPosted]);

  return enabled && update?.league === league && update.teams === teams ? update.data : null;
}
