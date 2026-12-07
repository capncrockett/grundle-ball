// frontend/src/pages/PlayoffsPage.tsx
//
// The official Playoffs page. Renders Sleeper's real winners_bracket /
// losers_bracket directly - no custom cross-bracket routing. See
// src/sleeperBracket/resolveBracket.ts for the transform.
//
// Until Sleeper records the final regular-season week, its bracket only
// mirrors the current standings, so Live shows a notice instead and the page
// opens on If Today. Once the regular season is final, it opens on Live.

import { useEffect, useMemo, useReducer, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getLeague,
  getNFLState,
  getLeagueRosters,
  getLeagueUsers,
  getLosersBracket,
  getWinnersBracket,
} from '../api/sleeper';
import type { SleeperLeague } from '../api/sleeper';
import { mergeRostersAndUsersToTeams, computeSeeds } from '../utils/sleeperTransforms';
import { resolveBracketMatchups } from '../sleeperBracket/resolveBracket';
import type { ResolvedBracketMatchup } from '../sleeperBracket/types';
import { SleeperBracketBoard } from '../components/sleeperBracket/SleeperBracketBoard';
import type { Team } from '../models/fantasy';
import {
  buildIfTodayBracket,
  buildIfTodayToiletBowl,
  seasonAverage,
} from '../sleeperBracket/ifToday';
import { PlayoffRacePanels } from '../components/PlayoffRacePanels';
import { buildPlayoffNarratives } from './narratives';
import type { ScheduledGame } from '../utils/seedRanges';
import {
  computeGrundleSeedRanges,
  gamesPlayed,
  loadRemainingGames,
  regularSeasonFinal,
  regularSeasonWeeksFor,
} from '../utils/grundleSeedRanges';
import { loadCompletedScores, simulateGrundleSeason } from '../utils/grundleOdds';
import { useGrundleLiveWeek } from '../utils/useGrundleLiveWeek';
import { PlayoffsNotLiveNotice } from '../components/common/PlayoffsNotLiveNotice';
import { LEAGUE_ID } from '../config/league';

type PlayoffView = 'live' | 'if-today';

export default function PlayoffsPage() {
  // null until a reader picks a view; the default then follows the season.
  const [chosenView, setChosenView] = useState<PlayoffView | null>(null);
  const [currentWeek, setCurrentWeek] = useState<number | null>(null);
  const [previewWarning, setPreviewWarning] = useState<string | null>(null);
  const [bracketError, setBracketError] = useState<string | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [league, setLeague] = useState<SleeperLeague | null>(null);
  const [remainingGames, setRemainingGames] = useState<ScheduledGame[] | null>(null);
  const [completedScores, setCompletedScores] = useState<Map<number, number[]> | null>(null);
  const [winners, setWinners] = useState<ResolvedBracketMatchup[]>([]);
  const [losers, setLosers] = useState<ResolvedBracketMatchup[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, reloadPlayoffs] = useReducer((revision: number) => revision + 1, 0);
  const liveWeek = useGrundleLiveWeek(league, teams, reloadPlayoffs);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        setIsLoading(true);
        setError(null);
        setBracketError(null);
        setPreviewWarning(null);
        setCurrentWeek(null);

        const [leagueData, users, rosters, brackets, nflState] = await Promise.all([
          getLeague(LEAGUE_ID),
          getLeagueUsers(LEAGUE_ID),
          getLeagueRosters(LEAGUE_ID),
          Promise.all([getWinnersBracket(LEAGUE_ID), getLosersBracket(LEAGUE_ID)])
            .then((data) => ({ data, error: null }))
            .catch(() => ({ data: [[], []], error: 'Sleeper bracket data is unavailable.' })),
          getNFLState().catch(() => null),
        ]);
        if (cancelled) return;
        setBracketError(brackets.error);
        setCurrentWeek(nflState?.season === leagueData.season ? nflState.week : null);
        if (!nflState || nflState.season !== leagueData.season) {
          setPreviewWarning(
            'Race updates are unavailable for this season. The standings preview is still available.',
          );
        }
        const [winnersBracket, losersBracket] = brackets.data;
        const merged = mergeRostersAndUsersToTeams(rosters, users, leagueData);
        setLeague(leagueData);
        setTeams(merged);
        setWinners(resolveBracketMatchups(winnersBracket));
        setLosers(resolveBracketMatchups(losersBracket));
        // The race schedule and completed scores refine conservative bounds
        // and add odds without delaying the published bracket or the preview.
        if (merged.some((team) => gamesPlayed(team) > 0)) {
          void loadRemainingGames(LEAGUE_ID, merged, regularSeasonWeeksFor(leagueData)).then(
            (schedule) => {
              if (!cancelled) setRemainingGames(schedule);
            },
          );
          void loadCompletedScores(LEAGUE_ID, merged).then((scores) => {
            if (!cancelled) setCompletedScores(scores);
          });
        }
      } catch (err) {
        if (cancelled) return;
        console.error(err);
        setError(err instanceof Error ? err.message : 'Unknown error');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [revision]);

  const teamsById = useMemo(() => {
    const map = new Map<number, Team>();
    teams.forEach((team) => map.set(team.sleeperRosterId, team));
    return map;
  }, [teams]);

  const hasBracket = winners.length > 0 || losers.length > 0;
  const hasCompletedGame = teams.some((team) => gamesPlayed(team) > 0);
  const hasBracketResult = [...winners, ...losers].some(
    (matchup) => matchup.winnerRosterId !== null || matchup.loserRosterId !== null,
  );
  const regularSeasonWeeks = regularSeasonWeeksFor(league);
  const playoffsLive = hasBracketResult || regularSeasonFinal(teams, regularSeasonWeeks);
  const playoffWeekStart =
    typeof league?.settings.playoff_week_start === 'number' &&
    league.settings.playoff_week_start > 0
      ? league.settings.playoff_week_start
      : 15;
  const playoffTeams =
    typeof league?.settings.playoff_teams === 'number' ? league.settings.playoff_teams : 6;
  const totalRosters = league?.total_rosters ?? teams.length;

  const seededTeams = useMemo(() => computeSeeds(teams), [teams]);
  const preview = useMemo(() => buildIfTodayBracket(seededTeams), [seededTeams]);
  const toiletPreview = useMemo(() => buildIfTodayToiletBowl(seededTeams), [seededTeams]);
  const lastPlaceRosterId = toiletPreview.find((game) => game.placement === 11)?.loserRosterId;
  const lastPlaceTeam = seededTeams.find((team) => team.sleeperRosterId === lastPlaceRosterId);
  const previewTeams = useMemo(
    () => new Map(seededTeams.map((team) => [team.sleeperRosterId, team])),
    [seededTeams],
  );
  const averages = useMemo(
    () => new Map(seededTeams.map((team) => [team.sleeperRosterId, seasonAverage(team)])),
    [seededTeams],
  );
  const narratives = useMemo(() => {
    if (currentWeek == null || !hasCompletedGame) return null;
    const simulation = simulateGrundleSeason(
      seededTeams,
      remainingGames,
      completedScores,
      regularSeasonWeeks,
      { liveWeek },
    );
    return buildPlayoffNarratives(
      seededTeams,
      currentWeek,
      computeGrundleSeedRanges(seededTeams, remainingGames, regularSeasonWeeks),
      simulation.scheduleComplete ? simulation.outlooks : undefined,
    );
  }, [
    seededTeams,
    currentWeek,
    hasCompletedGame,
    remainingGames,
    completedScores,
    regularSeasonWeeks,
    liveWeek,
  ]);
  const supportsPreview = playoffTeams === 6;
  // Without a preview to fall back on, Live (and its notice) is the only view.
  const view = chosenView ?? (playoffsLive || !supportsPreview ? 'live' : 'if-today');

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Playoffs</h1>
        <p className="text-sm text-base-content/60">
          Live shows {league ? `the ${league.season}` : 'the'} official bracket from Sleeper once
          the regular season is final. If Today previews the bracket as if the season ended now.
        </p>
      </div>

      {supportsPreview && (
        <div className="join" aria-label="Playoff view">
          <button
            className={`btn join-item ${view === 'live' ? 'btn-primary' : ''}`}
            aria-pressed={view === 'live'}
            onClick={() => {
              setChosenView('live');
            }}
          >
            Live Playoffs
          </button>
          <button
            className={`btn join-item ${view === 'if-today' ? 'btn-primary' : ''}`}
            aria-pressed={view === 'if-today'}
            onClick={() => {
              setChosenView('if-today');
            }}
          >
            If Today
          </button>
        </div>
      )}
      {!isLoading && !error && view === 'if-today' && supportsPreview && (
        <div className="space-y-4">
          <div>
            <h2 className="text-xl font-bold">If the Season Ended Today</h2>
            <p className="text-sm text-base-content/70">
              Current league seeds, with every Championship and Toilet Bowl game projected using
              season-long average points per week. Equal averages favor the better seed. This is a
              hypothetical preview, not Sleeper results.
            </p>
          </div>
          {previewWarning && <div className="alert alert-warning">{previewWarning}</div>}
          {!hasCompletedGame ? (
            <div className="alert">
              The preview will be available once regular-season games have been played.
            </div>
          ) : preview.length === 0 ? (
            <div className="alert">Not enough teams to seed the six-team playoff preview.</div>
          ) : (
            <>
              <PlayoffRacePanels narratives={narratives} liveWeek={liveWeek} />
              <SleeperBracketBoard
                title="Projected Championship Bracket"
                subtitle="Seeds 1-6 - projected weekly averages"
                matchups={preview}
                teamsById={previewTeams}
                projectedScores={averages}
                weekStart={playoffWeekStart}
              />
              {toiletPreview.length > 0 ? (
                <div className="space-y-4 pt-6">
                  <div
                    className="alert border border-warning/60 bg-warning/10"
                    data-testid="projected-last-place"
                  >
                    <div>
                      <h3 className="font-bold">
                        Projected King (Last Place): {lastPlaceTeam?.teamName}
                      </h3>
                      <p className="text-sm">
                        The loser advances toward last place; the final loser finishes 12th and
                        receives pick 1.01. Based on season averages, not a confirmed finish.
                      </p>
                    </div>
                  </div>
                  <SleeperBracketBoard
                    title="Projected Toilet Bowl"
                    subtitle="Seeds 7-12 - losers advance; seeds 11 and 12 receive byes"
                    matchups={toiletPreview}
                    teamsById={previewTeams}
                    projectedScores={averages}
                    weekStart={playoffWeekStart}
                    advance="loser"
                  />
                </div>
              ) : (
                <div className="alert">
                  Not enough teams to seed the six-team Toilet Bowl preview.
                </div>
              )}
            </>
          )}
        </div>
      )}
      {view === 'live' && !isLoading && !error && !playoffsLive && (
        <PlayoffsNotLiveNotice
          finalWeek={regularSeasonWeeks}
          ifToday={
            supportsPreview ? (
              <button
                type="button"
                className="link font-semibold"
                onClick={() => {
                  setChosenView('if-today');
                }}
              >
                If Today
              </button>
            ) : (
              <Link to="/standings" className="link font-semibold">
                Standings
              </Link>
            )
          }
        />
      )}
      {view === 'live' && !isLoading && !error && playoffsLive && bracketError && (
        <div className="alert alert-error">Failed to load the playoff bracket: {bracketError}</div>
      )}
      {isLoading && (
        <div className="flex justify-center py-10">
          <span className="loading loading-spinner loading-lg" />
        </div>
      )}

      {error && !isLoading && (
        <div className="alert alert-error">
          <span>Failed to load the playoff bracket: {error}</span>
        </div>
      )}

      {view === 'live' && !isLoading && !error && playoffsLive && !bracketError && !hasBracket && (
        <div className="alert" data-testid="playoffs-not-started">
          <span>
            Playoffs haven&apos;t been seeded yet. Sleeper is configured to begin the bracket in
            Week {playoffWeekStart}, or see the current{' '}
            <Link to="/standings" className="link">
              standings
            </Link>
            .
          </span>
        </div>
      )}

      {view === 'live' && !isLoading && !error && playoffsLive && !bracketError && hasBracket && (
        <div className="space-y-10">
          {winners.length > 0 && (
            <SleeperBracketBoard
              title="Championship Bracket"
              subtitle={`Places 1-${String(playoffTeams)}`}
              matchups={winners}
              teamsById={teamsById}
              weekStart={playoffWeekStart}
            />
          )}
          {losers.length > 0 && (
            <SleeperBracketBoard
              title="Consolation Bracket"
              subtitle={`Places ${String(playoffTeams + 1)}-${String(totalRosters)}`}
              matchups={losers}
              teamsById={teamsById}
              placementOffset={playoffTeams}
              placementOrder="reverse"
              weekStart={playoffWeekStart}
            />
          )}
        </div>
      )}
    </div>
  );
}
