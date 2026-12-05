// frontend/src/pages/GrundleBowlStandingsPage.tsx
//
// The Grundle Bowl Beta's standings: the current seeds, where each would
// start under the Keeper Bowl proposal, and an Outlook bar split by those
// starting spots. Seeding and the simulation are the Standings page's own;
// only what each seed plays for changes. See bracket/outlook.ts.

import { useEffect, useMemo, useRef, useState } from 'react';
import { getLeague, getLeagueRosters, getLeagueUsers } from '../api/sleeper';
import { computeSeeds, mergeRostersAndUsersToTeams } from '../utils/sleeperTransforms';
import type { ScheduledGame } from '../utils/seedRanges';
import {
  computeGrundleSeedRanges,
  gamesPlayed,
  loadRemainingGames,
  regularSeasonWeeksFor,
} from '../utils/grundleSeedRanges';
import { loadCompletedScores, simulateGrundleSeason } from '../utils/grundleOdds';
import type { Team } from '../models/fantasy';
import { TeamAvatars } from '../components/common/TeamAvatars';
import {
  OutlookKey,
  OutlookSegmentList,
  SeasonOutlookBar,
} from '../components/common/SeasonOutlookBar';
import { StickyTableHeader, type TableColumn } from '../components/common/StickyTableHeader';
import {
  GRUNDLE_BOWL_OUTLOOK_SEGMENTS,
  GRUNDLE_BOWL_OUTLOOK_TOTAL,
  startingSpot,
} from '../bracket/outlook';
import { LEAGUE_ID } from '../config/league';

// Tighter cells on phones keep Seed, Team and the whole Outlook bar on screen.
const TABLE_CLASS = 'table table-zebra w-full max-sm:[&_td]:px-2 max-sm:[&_th]:px-2';

const formatRecord = (record: Team['record']): string => {
  const base = `${record.wins.toString()}-${record.losses.toString()}`;
  return record.ties ? `${base}-${record.ties.toString()}` : base;
};

const SEED_PATHS = [
  { seeds: 'Seeds 1-2', path: 'Bye into Champ Bowl Round 2.' },
  {
    seeds: 'Seeds 3-6',
    path: 'Champ Round 1. Winners advance; losers drop into the Keeper Bowl instead of going home.',
  },
  {
    seeds: 'Seeds 7-10',
    path: 'Toilet Round 1. Winners climb into the Keeper Bowl; losers stay in the Toilet Bowl.',
  },
  { seeds: 'Seeds 11-12', path: 'Bye in the Toilet Bowl.' },
];

export default function GrundleBowlStandingsPage() {
  const tableRef = useRef<HTMLTableElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [regularSeasonWeeks, setRegularSeasonWeeks] = useState<number>(14);
  const [remainingGames, setRemainingGames] = useState<ScheduledGame[] | null>(null);
  const [completedScores, setCompletedScores] = useState<Map<number, number[]> | null>(null);
  const [oddsPending, setOddsPending] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [league, users, rosters] = await Promise.all([
          getLeague(LEAGUE_ID),
          getLeagueUsers(LEAGUE_ID),
          getLeagueRosters(LEAGUE_ID),
        ]);
        if (cancelled) return;
        const totalWeeks = regularSeasonWeeksFor(league);
        const merged = mergeRostersAndUsersToTeams(rosters, users, league);
        const hasCompletedGames = merged.some((team) => gamesPlayed(team) > 0);
        setRegularSeasonWeeks(totalWeeks);
        setTeams(hasCompletedGames ? computeSeeds(merged) : merged);
        // The schedule and scores add odds; the seeds show while they load.
        if (hasCompletedGames) {
          const schedule = loadRemainingGames(LEAGUE_ID, merged, totalWeeks).then((games) => {
            if (!cancelled) setRemainingGames(games);
          });
          const scores = loadCompletedScores(LEAGUE_ID, merged).then((weekly) => {
            if (!cancelled) setCompletedScores(weekly);
          });
          void Promise.all([schedule, scores]).then(() => {
            if (!cancelled) setOddsPending(false);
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
  }, []);

  const hasStandings = teams.some((team) => gamesPlayed(team) > 0);
  const gamesRemain = teams.some((team) => gamesPlayed(team) < regularSeasonWeeks);
  const seedRanges = useMemo(
    () =>
      hasStandings ? computeGrundleSeedRanges(teams, remainingGames, regularSeasonWeeks) : null,
    [hasStandings, teams, remainingGames, regularSeasonWeeks],
  );
  const simulation = useMemo(
    () =>
      hasStandings
        ? simulateGrundleSeason(teams, remainingGames, completedScores, regularSeasonWeeks)
        : null,
    [hasStandings, teams, remainingGames, completedScores, regularSeasonWeeks],
  );
  const teamsBySeed = useMemo(
    () => new Map(teams.map((team) => [team.seed, team] as const)),
    [teams],
  );

  // One list drives the table's header and its sticky copy, so they cannot drift.
  const columns: TableColumn[] = [
    { key: 'seed', label: 'Seed' },
    { key: 'team', label: 'Team' },
    ...(gamesRemain
      ? [
          {
            key: 'outlook',
            label: 'Outlook',
            title: "Where each team's simulated finishes would start. Tap a bar for the numbers.",
          },
        ]
      : []),
    { key: 'start', label: 'Starts In', title: 'Where this seed starts under the proposal' },
    { key: 'record', label: 'Record' },
    { key: 'pf', label: 'Points For' },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Grundle Bowl Standings</h1>
        <p className="text-sm text-base-content/60">
          The current seeds under the Keeper Bowl proposal. Seeding follows the league&apos;s rules;
          what changes is what each seed plays for.
        </p>
      </div>

      <section className="card bg-base-100 border border-base-300" aria-labelledby="seed-paths">
        <div className="card-body p-4 gap-2">
          <h2 id="seed-paths" className="card-title text-base">
            What each seed plays for
          </h2>
          <ul className="text-sm leading-snug space-y-1">
            {SEED_PATHS.map((entry) => (
              <li key={entry.seeds}>
                <span className="font-semibold">{entry.seeds}:</span> {entry.path}
              </li>
            ))}
          </ul>
          <p className="text-sm">
            The Keeper Bowl champion finishes 5th and earns one extra keeper next season.
          </p>
        </div>
      </section>

      {isLoading && (
        <div className="flex justify-center py-10">
          <span className="loading loading-spinner loading-lg" />
        </div>
      )}

      {error && !isLoading && (
        <div className="alert alert-error">
          <span>Failed to load the standings: {error}</span>
        </div>
      )}

      {!isLoading && !error && !hasStandings && (
        <div className="alert">Seeds appear once regular-season games have been played.</div>
      )}

      {!isLoading && !error && hasStandings && (
        <div className="space-y-3">
          {gamesRemain && <OutlookKey segments={GRUNDLE_BOWL_OUTLOOK_SEGMENTS} />}
          <div>
            <StickyTableHeader
              columns={columns}
              tableRef={tableRef}
              scrollRef={scrollRef}
              tableClassName={TABLE_CLASS}
            />
            {/* Scrolls sideways only; the page itself scrolls through all twelve teams. */}
            <div
              ref={scrollRef}
              className="overflow-x-auto overscroll-x-contain touch-pan-x touch-pan-y"
            >
              <table ref={tableRef} className={TABLE_CLASS} aria-label="Grundle Bowl standings">
                <thead className="bg-base-200">
                  <tr>
                    {columns.map((column) => (
                      <th key={column.key} title={column.title}>
                        {column.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {teams.map((team) => {
                    const seed = team.seed ?? team.rank;
                    const spot = startingSpot(seed);
                    const opponent =
                      spot?.opponentSeed != null ? teamsBySeed.get(spot.opponentSeed) : undefined;
                    const outlook = simulation?.outlooks.get(team.sleeperRosterId);
                    const bounds = seedRanges?.get(team.sleeperRosterId) ?? {
                      best: 1,
                      worst: teams.length,
                    };

                    return (
                      <tr key={team.sleeperRosterId}>
                        <td className="font-semibold">{seed}</td>
                        <td>
                          <div className="flex items-center gap-2">
                            <TeamAvatars
                              teamName={team.teamName}
                              teamAvatarUrl={team.teamAvatarUrl}
                              userAvatarUrl={team.userAvatarUrl}
                              userDisplayName={team.ownerDisplayName}
                              showUserAvatar={false}
                              size="md"
                            />
                            <span>{team.teamName}</span>
                          </div>
                        </td>
                        {gamesRemain && (
                          <td>
                            {outlook ? (
                              <SeasonOutlookBar
                                teamName={team.teamName}
                                outlook={outlook}
                                bounds={bounds}
                                segments={GRUNDLE_BOWL_OUTLOOK_SEGMENTS}
                                total={GRUNDLE_BOWL_OUTLOOK_TOTAL}
                              />
                            ) : (
                              '-'
                            )}
                          </td>
                        )}
                        <td className="text-sm">
                          {spot ? (
                            <>
                              <div className="font-medium whitespace-nowrap">{spot.label}</div>
                              {opponent && spot.opponentSeed != null && (
                                <div className="text-xs text-base-content/60">
                                  vs #{spot.opponentSeed} {opponent.teamName}
                                </div>
                              )}
                            </>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td>{formatRecord(team.record)}</td>
                        <td>{team.pointsFor.toFixed(2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          {gamesRemain && simulation?.scheduleComplete && (
            <p className="text-xs text-base-content/70">
              <span className="font-semibold">Outlook</span> splits{' '}
              {simulation.runs.toLocaleString()} simulated finishes to the regular season by where
              each team would start: <OutlookSegmentList segments={GRUNDLE_BOWL_OUTLOOK_SEGMENTS} />
              . Tap a bar for the exact numbers and the overall Champ Bowl odds. The simulation and
              seeding are the same as on Standings. They are estimates, not guarantees; 100% and 0%
              appear only once a result is mathematically settled.
            </p>
          )}
          {gamesRemain && !oddsPending && !simulation?.scheduleComplete && (
            <p className="text-xs text-base-content/70" role="status">
              Outlook odds are unavailable because Sleeper did not return every completed score and
              remaining matchup.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
