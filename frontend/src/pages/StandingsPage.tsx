// src/pages/StandingsPage.tsx

import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { getLeague, getLeagueRosters, getLeagueUsers } from '../api/sleeper';
import type { SleeperLeague } from '../api/sleeper';
import { mergeRostersAndUsersToTeams, computeSeeds } from '../utils/sleeperTransforms';
import type { ScheduledGame } from '../utils/seedRanges';
import {
  computeGrundleSeedRanges,
  gamesPlayed,
  loadRemainingGames,
  regularSeasonWeeksFor,
} from '../utils/grundleSeedRanges';
import {
  GRUNDLE_BYE_SEEDS,
  GRUNDLE_PLAYOFF_TEAMS,
  loadCompletedScores,
  simulateGrundleSeason,
} from '../utils/grundleOdds';
import type { Team } from '../models/fantasy';
import { TeamAvatars } from '../components/common/TeamAvatars';
import { LiveOutlookStatus } from '../components/common/LiveOutlookStatus';
import { useGrundleLiveWeek } from '../utils/useGrundleLiveWeek';
import {
  OutlookKey,
  OutlookSegmentList,
  SeasonOutlookBar,
} from '../components/common/SeasonOutlookBar';
import {
  playoffOutlookSegments,
  playoffOutlookTotal,
  type OutlookSegment,
  type OutlookTotal,
} from '../components/common/outlookSegments';
import { StickyTableHeader, type TableColumn } from '../components/common/StickyTableHeader';
import { computeStandingsInsights, MIN_GAMES_FOR_INSIGHTS } from './standingsInsights';
import { STANDINGS_GLOSSARY, type GlossaryEntry } from './narratives.tsx';
import {
  findMatchupForTeam,
  getLatestCompletedWeek,
  getMatchupMarginsForWeek,
  getStoredMatchups,
  normalizeTeamName,
} from '../data/matchupHistory';
import { LEAGUE_ID } from '../config/league';

const InsightChip = ({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) => (
  <span className="badge badge-outline gap-1 py-3 h-auto max-w-full cursor-help" title={detail}>
    <span className="font-semibold text-base-content/70">{label}:</span>
    <span className="truncate">{value}</span>
  </span>
);

const formatRecord = (record: Team['record']): string => {
  const base = `${record.wins.toString()}-${record.losses.toString()}`;
  return record.ties ? `${base}-${record.ties.toString()}` : base;
};

type DivisionRosterGroup = {
  divisionId: number | null;
  divisionName: string;
  divisionAvatarUrl: string | null;
  members: Team[];
};

const groupTeamsByDivision = (teams: Team[]): DivisionRosterGroup[] => {
  const grouped = teams.reduce((groups, team) => {
    const key = team.divisionId ?? -1;
    const members = groups.get(key) ?? [];
    members.push(team);
    groups.set(key, members);
    return groups;
  }, new Map<number, Team[]>());

  return Array.from(grouped.entries())
    .map(([divisionId, members]) => ({
      divisionId: divisionId === -1 ? null : divisionId,
      divisionName:
        members[0]?.divisionName ??
        (divisionId === -1 ? 'Unassigned' : `Division ${divisionId.toString()}`),
      divisionAvatarUrl: members[0]?.divisionAvatarUrl ?? null,
      members: [...members].sort((a, b) => a.teamName.localeCompare(b.teamName)),
    }))
    .sort((a, b) => {
      if (a.divisionId === null) return 1;
      if (b.divisionId === null) return -1;
      return a.divisionId - b.divisionId;
    });
};

// Tighter cells on phones keep Seed, Team and the whole Outlook bar on screen.
const STANDINGS_TABLE_CLASS = 'table table-zebra w-full max-sm:[&_td]:px-2 max-sm:[&_th]:px-2';

/**
 * Another view of these standings, such as the Grundle Bowl Beta's. It changes
 * only the words around the table and how the Outlook bars are split; the data,
 * seeding, simulation, and columns stay the page's own.
 */
export type StandingsView = {
  title: string;
  intro: ReactNode;
  /** Shown between the intro and the standings. */
  lead?: ReactNode;
  outlook: { segments: OutlookSegment[]; total: OutlookTotal };
  tableLabel: string;
  /** Badge tooltips and the glossary card, for a view whose postseason differs. */
  glossary?: GlossaryEntry[];
};

export function StandingsPage({ view }: { view?: StandingsView }) {
  const standingsTableRef = useRef<HTMLTableElement>(null);
  const standingsScrollRef = useRef<HTMLDivElement>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [regularSeasonWeeks, setRegularSeasonWeeks] = useState<number>(14);
  const [activeLeagueId, setActiveLeagueId] = useState<string | null>(null);
  const [leagueSeason, setLeagueSeason] = useState<string | null>(null);
  const [league, setLeague] = useState<SleeperLeague | null>(null);
  const [remainingGames, setRemainingGames] = useState<ScheduledGame[] | null>(null);
  const [completedScores, setCompletedScores] = useState<Map<number, number[]> | null>(null);
  const [oddsPending, setOddsPending] = useState<boolean>(true);
  const [revision, reloadStandings] = useReducer((revision: number) => revision + 1, 0);
  const liveWeek = useGrundleLiveWeek(league, teams, reloadStandings);

  // Best/worst seeds from the real remaining schedule (see grundleSeedRanges.ts).
  const seedRanges = useMemo(
    () =>
      teams.length ? computeGrundleSeedRanges(teams, remainingGames, regularSeasonWeeks) : null,
    [teams, remainingGames, regularSeasonWeeks],
  );

  // Playoff/bye odds from simulated finishes (see grundleOdds.ts).
  const simulation = useMemo(
    () =>
      teams.some((team) => gamesPlayed(team) > 0)
        ? simulateGrundleSeason(teams, remainingGames, completedScores, regularSeasonWeeks, {
            liveWeek,
          })
        : null,
    [teams, remainingGames, completedScores, regularSeasonWeeks, liveWeek],
  );
  const gamesRemain = teams.some((team) => gamesPlayed(team) < regularSeasonWeeks);
  // Constitution section 11: seeds 1-2 get byes, 3-6 play Round 1, 7-12 enter the
  // Toilet Bowl. Seed 6 has its own segment: it goes to the most points for among
  // the teams left after seeds 1-5, whatever their record.
  const leagueOutlookSegments = useMemo(
    () =>
      playoffOutlookSegments({
        teamCount: teams.length,
        playoffTeams: GRUNDLE_PLAYOFF_TEAMS,
        byeSeeds: GRUNDLE_BYE_SEEDS,
        outLabel: 'Toilet Bowl',
        lastSeed: { label: '6th Seed', detail: 'most PF of the rest' },
      }),
    [teams.length],
  );
  const outlookSegments = view?.outlook.segments ?? leagueOutlookSegments;
  const outlookTotal = view?.outlook.total ?? playoffOutlookTotal(GRUNDLE_PLAYOFF_TEAMS);
  const glossary = view?.glossary ?? STANDINGS_GLOSSARY;

  const storedMatchups = useMemo(
    () =>
      activeLeagueId && leagueSeason
        ? getStoredMatchups({ leagueId: activeLeagueId, season: leagueSeason })
        : [],
    [activeLeagueId, leagueSeason],
  );

  const findMatchup = (teamName: string, week?: number) =>
    findMatchupForTeam(teamName, { week, matchups: storedMatchups });

  const computeSeedAfterFlip = (
    team: Team,
    allTeams: Team[],
    matchupMargin: number,
    opponentName: string | null,
  ): number | null => {
    if (!opponentName) return null;
    const opponent = allTeams.find(
      (t) => normalizeTeamName(t.teamName) === normalizeTeamName(opponentName),
    );
    if (!opponent) return null;

    const adjusted = allTeams.map((t) => ({ ...t, record: { ...t.record } }));
    const target = adjusted.find((t) => t.sleeperRosterId === team.sleeperRosterId);
    const targetOpp = adjusted.find((t) => t.sleeperRosterId === opponent.sleeperRosterId);
    if (!target || !targetOpp) return null;

    if (matchupMargin > 0) {
      target.record.wins = Math.max(0, target.record.wins - 1);
      target.record.losses += 1;
      targetOpp.record.wins += 1;
      targetOpp.record.losses = Math.max(0, targetOpp.record.losses - 1);
    } else if (matchupMargin < 0) {
      target.record.wins += 1;
      target.record.losses = Math.max(0, target.record.losses - 1);
      targetOpp.record.wins = Math.max(0, targetOpp.record.wins - 1);
      targetOpp.record.losses += 1;
    } else {
      // tie margin unlikely; treat as no-op
      return null;
    }

    const reseeded = computeSeeds(adjusted);
    return reseeded.find((t) => t.sleeperRosterId === team.sleeperRosterId)?.seed ?? null;
  };

  const bestWorstRange = (
    team: Team,
    allTeams: Team[],
    marginByTeam: Map<string, number>,
    latestWeek: number | null,
  ): { best: number; worst: number; label: string; statCorrectionRisk: boolean } => {
    const remaining = Math.max(regularSeasonWeeks - gamesPlayed(team), 0);
    const currentSeed = team.seed ?? team.rank;
    const normalizedName = normalizeTeamName(team.teamName);
    const margin = marginByTeam.get(team.teamName) ?? marginByTeam.get(normalizedName);

    const withinCorrectionThreshold = margin != null && Math.abs(margin) <= 8;
    const matchup = latestWeek !== null ? findMatchup(team.teamName, latestWeek) : null;
    let flippedSeed: number | null = null;
    if (withinCorrectionThreshold && matchup) {
      flippedSeed = computeSeedAfterFlip(team, allTeams, margin, matchup.opponent);
    }
    const statCorrectionRisk =
      withinCorrectionThreshold && flippedSeed != null && flippedSeed !== currentSeed;

    if (remaining === 0) {
      return {
        best: currentSeed,
        worst: currentSeed,
        label: `${currentSeed.toString()}-${currentSeed.toString()}`,
        statCorrectionRisk,
      };
    }

    const bounds = seedRanges?.get(team.sleeperRosterId) ?? {
      best: currentSeed,
      worst: currentSeed,
    };

    return {
      best: bounds.best,
      worst: bounds.worst,
      label: `${bounds.best.toString()}-${bounds.worst.toString()}`,
      statCorrectionRisk,
    };
  };

  // Seeds 1-3 are the division winners and seeds 1-2 get the bye, so a
  // worst-case seed inside those cuts clinches them.
  const teamBadges = (
    team: Team,
    bw: { best: number; worst: number; statCorrectionRisk: boolean },
  ): string[] => {
    const badges = new Set<string>();
    const seed = team.seed ?? team.rank;
    if (bw.worst <= 1) {
      badges.add('*');
      badges.add('z');
    } else if (bw.worst <= 2) {
      badges.add('z');
    }
    if (bw.worst <= 3) badges.add('y');
    if (bw.worst <= 6) badges.add('x');
    if (seed === 6) badges.add('6');
    return Array.from(badges);
  };

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        setIsLoading(true);
        setError(null);

        const [league, users, rosters] = await Promise.all([
          getLeague(LEAGUE_ID),
          getLeagueUsers(LEAGUE_ID),
          getLeagueRosters(LEAGUE_ID),
        ]);
        if (cancelled) return;

        const totalWeeks = regularSeasonWeeksFor(league);
        setRegularSeasonWeeks(totalWeeks);
        setActiveLeagueId(league.league_id);
        setLeagueSeason(league.season);
        setLeague(league);

        const merged = mergeRostersAndUsersToTeams(rosters, users, league);
        const hasCompletedGames = merged.some((team) => gamesPlayed(team) > 0);

        setTeams(hasCompletedGames ? computeSeeds(merged) : merged);
        // Schedule data only refines the conservative ranges and adds odds.
        // Keep the standings available while these optional requests are pending.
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
  }, [revision]);

  const latestCompletedWeek = useMemo(
    () => getLatestCompletedWeek(storedMatchups),
    [storedMatchups],
  );

  const marginByTeam = useMemo(() => {
    if (latestCompletedWeek === null) return new Map<string, number>();
    return getMatchupMarginsForWeek(latestCompletedWeek, storedMatchups);
  }, [latestCompletedWeek, storedMatchups]);

  const insights = computeStandingsInsights(teams);
  const hasDivisionData = teams.some((team) => team.divisionId !== null);
  const hasStandingsData = teams.some((team) => gamesPlayed(team) > 0);
  const preseasonDivisions = useMemo(() => groupTeamsByDivision(teams), [teams]);

  // Sleeper reports `settings.divisions` only for leagues actually configured
  // with divisions. A league genuinely built without divisions omits it
  // entirely, which looks identical to
  // `hasDivisionData` being false for a division-having league that simply
  // hasn't returned roster assignments yet. Distinguish "no divisions by
  // design" from "division data is missing" using that settings field, so a
  // divisionless league doesn't get a misleading "did not return division
  // assignments" warning.
  const leagueHasDivisionsConfigured =
    typeof league?.settings.divisions === 'number' && league.settings.divisions > 0;
  const isDivisionlessLeague = !hasDivisionData && !leagueHasDivisionsConfigured;
  const showDivisionDataWarning = !hasDivisionData && leagueHasDivisionsConfigured;
  const showDivisionColumn = !isDivisionlessLeague;
  // One list drives the table's header and its sticky copy, so they cannot drift.
  const standingsColumns: TableColumn[] = [
    { key: 'seed', label: 'Seed' },
    { key: 'team', label: 'Team' },
    ...(gamesRemain
      ? [
          {
            key: 'outlook',
            label: 'Outlook',
            title: "Where each team's simulated finishes land. Tap a bar for the numbers.",
          },
        ]
      : []),
    ...(showDivisionColumn ? [{ key: 'division', label: 'Division' }] : []),
    { key: 'bw', label: 'B/W' },
    { key: 'owner', label: 'Owner' },
    { key: 'record', label: 'Record' },
    { key: 'pf', label: 'Points For' },
    { key: 'pa', label: 'Points Against' },
    { key: 'avg-pf', label: 'Avg PF/Week' },
    { key: 'pa-pf', label: 'PA/PF' },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      <h1 className="text-2xl font-bold mb-2">{view?.title ?? 'Standings'}</h1>
      <p className="text-sm text-base-content/60 mb-4">
        {view
          ? view.intro
          : leagueSeason === null
            ? 'Live standings and division assignments from Sleeper.'
            : hasStandingsData
              ? 'Live seeds derived from Sleeper rosters and records.'
              : `${leagueSeason} preseason divisions from Sleeper. Live standings begin when Week 1 results are complete.`}
      </p>
      {view?.lead && <div className="mb-4">{view.lead}</div>}

      {isLoading && (
        <div className="flex justify-center py-10">
          <span className="loading loading-spinner loading-lg" />
        </div>
      )}

      {error && !isLoading && (
        <div className="alert alert-error mb-4">
          <span>Failed to load standings: {error}</span>
        </div>
      )}

      {!isLoading && !error && teams.length === 0 && (
        <p className="text-sm text-base-content/60">No teams found.</p>
      )}

      {!isLoading && !error && teams.length > 0 && (
        <>
          {insights ? (
            <div className="flex flex-wrap gap-2 mb-4" role="list" aria-label="Standings notes">
              <InsightChip
                label="Toughest schedule"
                value={insights.toughestSchedule.teamName}
                detail={`${insights.toughestSchedule.teamName} is eating ${insights.toughestSchedule.paPerGame.toFixed(1)} PA per week (league avg ${insights.leagueAvgPaPerGame.toFixed(1)}).`}
              />
              <InsightChip
                label="Easiest schedule"
                value={insights.easiestSchedule.teamName}
                detail={`${insights.easiestSchedule.teamName} sees only ${insights.easiestSchedule.paPerGame.toFixed(1)} PA per week.`}
              />
              <InsightChip
                label="Luckiest"
                value={insights.luckiestRecord.teamName}
                detail={`Seeded #${insights.luckiestRecord.standingRank.toString()} but sits #${insights.luckiestRecord.pfRank.toString()} in PF (diff ${insights.luckiestRecord.fortuneScore.toString()}). Low PA and timing are doing work.`}
              />
              <InsightChip
                label="Unluckiest"
                value={insights.unluckiestRecord.teamName}
                detail={`Owns #${insights.unluckiestRecord.pfRank.toString()} PF but is seeded #${insights.unluckiestRecord.standingRank.toString()} (diff ${insights.unluckiestRecord.fortuneScore.toString()}). Running into weekly hammers.`}
              />
            </div>
          ) : (
            hasStandingsData && (
              <p className="text-sm text-base-content/60 mb-4">
                Waiting until week {MIN_GAMES_FOR_INSIGHTS} to generate insights...
              </p>
            )
          )}
          {!hasStandingsData ? (
            <section aria-labelledby="preseason-divisions-heading" data-testid="division-preseason">
              {showDivisionDataWarning && (
                <div className="alert alert-warning mb-4">
                  <span>Sleeper did not return division assignments for any roster.</span>
                </div>
              )}
              <div className="mb-4">
                <h2 id="preseason-divisions-heading" className="text-lg font-semibold">
                  {leagueSeason ? `${leagueSeason} ` : ''}
                  {isDivisionlessLeague ? 'Preseason Rosters' : 'Preseason Divisions'}
                </h2>
                <p className="text-sm text-base-content/60">
                  {isDivisionlessLeague
                    ? 'This league does not use divisions. Seeds, ranges, and performance stats will appear once completed games create real standings.'
                    : 'Division assignments are live. Seeds, ranges, and performance stats will appear once completed games create real standings.'}
                </p>
              </div>
              {isDivisionlessLeague ? (
                <div className="card border border-base-300 bg-base-200">
                  <div className="card-body gap-3 p-4">
                    <ul className="divide-y divide-base-300">
                      {[...teams]
                        .sort((a, b) => a.teamName.localeCompare(b.teamName))
                        .map((team) => (
                          <li
                            key={team.sleeperRosterId}
                            className="flex items-center gap-2 py-2 first:pt-0 last:pb-0"
                          >
                            <TeamAvatars
                              teamName={team.teamName}
                              teamAvatarUrl={team.teamAvatarUrl}
                              userAvatarUrl={team.userAvatarUrl}
                              userDisplayName={team.ownerDisplayName}
                              showUserAvatar={false}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium">{team.teamName}</div>
                              <div className="truncate text-xs text-base-content/60">
                                {team.ownerDisplayName}
                              </div>
                            </div>
                          </li>
                        ))}
                    </ul>
                  </div>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-3">
                  {preseasonDivisions.map((division) => (
                    <div
                      key={division.divisionId ?? 'unassigned'}
                      className="card border border-base-300 bg-base-200"
                    >
                      <div className="card-body gap-3 p-4">
                        <div className="flex items-center gap-3">
                          {division.divisionAvatarUrl ? (
                            <div className="avatar">
                              <div className="w-10 rounded">
                                <img src={division.divisionAvatarUrl} alt="" />
                              </div>
                            </div>
                          ) : null}
                          <div>
                            <h3 className="card-title text-base">{division.divisionName}</h3>
                            <p className="text-xs text-base-content/60">
                              {division.members.length}{' '}
                              {division.members.length === 1 ? 'team' : 'teams'}
                            </p>
                          </div>
                        </div>
                        <ul className="divide-y divide-base-300">
                          {division.members.map((team) => (
                            <li
                              key={team.sleeperRosterId}
                              className="flex items-center gap-2 py-2 first:pt-0 last:pb-0"
                            >
                              <TeamAvatars
                                teamName={team.teamName}
                                teamAvatarUrl={team.teamAvatarUrl}
                                userAvatarUrl={team.userAvatarUrl}
                                userDisplayName={team.ownerDisplayName}
                                showUserAvatar={false}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="truncate text-sm font-medium">{team.teamName}</div>
                                <div className="truncate text-xs text-base-content/60">
                                  {team.ownerDisplayName}
                                </div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : showDivisionDataWarning ? (
            <div className="alert alert-warning mb-4">
              <span>Sleeper did not return division assignments for any roster.</span>
            </div>
          ) : isDivisionlessLeague ? null : insights ? (
            <>
              <div className="flex flex-wrap gap-2 mb-4" role="list" aria-label="Division notes">
                <InsightChip
                  label="Top division"
                  value={insights.highestAvgPfDivision?.divisionName ?? 'Division unknown'}
                  detail={`${insights.highestAvgPfDivision?.divisionName ?? 'Division unknown'} is averaging ${insights.highestAvgPfDivision?.avgPfPerGame.toFixed(1) ?? '-'} PF per week; top seed is ${insights.highestAvgPfDivision?.topSeed.teamName ?? '-'}.`}
                />
                <InsightChip
                  label="Softest division"
                  value={insights.lowestAvgPaDivision?.divisionName ?? 'Division unknown'}
                  detail={`${insights.lowestAvgPaDivision?.divisionName ?? 'Division unknown'} is seeing only ${insights.lowestAvgPaDivision?.avgPaPerGame.toFixed(1) ?? '-'} PA per week.`}
                />
              </div>
              <div className="overflow-auto overscroll-x-contain touch-pan-x touch-pan-y max-h-[60vh] mb-6 border border-base-300 rounded-lg">
                <table className="table table-compact w-full">
                  <thead className="sticky top-0 z-10 bg-base-200">
                    <tr>
                      <th>Avatar</th>
                      <th>Division</th>
                      <th>Teams</th>
                      <th>Avg PF/Week</th>
                      <th>Avg PA/Week</th>
                      <th>Top Seed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {insights.divisionStats.map((div) => (
                      <tr key={div.divisionId}>
                        <td>
                          {div.divisionAvatarUrl ? (
                            <div className="avatar">
                              <div className="w-8 rounded">
                                <img src={div.divisionAvatarUrl} alt={div.divisionName} />
                              </div>
                            </div>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td>{div.divisionName}</td>
                        <td className="text-center">{div.members.length}</td>
                        <td>{div.avgPfPerGame.toFixed(1)}</td>
                        <td>{div.avgPaPerGame.toFixed(1)}</td>
                        <td>
                          ({div.topSeed.standingRank}) {div.topSeed.teamName}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
          {hasStandingsData && (
            <>
              {gamesRemain && <OutlookKey segments={outlookSegments} />}
              {gamesRemain && simulation?.scheduleComplete && liveWeek && (
                <LiveOutlookStatus {...liveWeek} />
              )}
              <div>
                <StickyTableHeader
                  columns={standingsColumns}
                  tableRef={standingsTableRef}
                  scrollRef={standingsScrollRef}
                  tableClassName={STANDINGS_TABLE_CLASS}
                />
                {/* Scrolls sideways only; the page itself scrolls through all twelve teams. */}
                <div
                  ref={standingsScrollRef}
                  className="overflow-x-auto overscroll-x-contain touch-pan-x touch-pan-y"
                >
                  <table
                    ref={standingsTableRef}
                    className={STANDINGS_TABLE_CLASS}
                    aria-label={view?.tableLabel ?? 'Standings'}
                  >
                    <thead className="bg-base-200">
                      <tr>
                        {standingsColumns.map((column) => (
                          <th key={column.key} title={column.title}>
                            {column.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {teams.map((team) => {
                        const played = gamesPlayed(team);
                        const avgPoints = played > 0 ? team.pointsFor / played : 0;
                        const paPfRatio =
                          team.pointsFor > 0 ? team.pointsAgainst / team.pointsFor : null;
                        const bw = bestWorstRange(team, teams, marginByTeam, latestCompletedWeek);
                        const outlook = simulation?.outlooks.get(team.sleeperRosterId);

                        return (
                          <tr key={team.sleeperRosterId}>
                            <td className="font-semibold">{team.seed ?? team.rank}</td>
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
                                <span className="flex items-center gap-1">
                                  {team.teamName}
                                  <span className="flex items-center gap-0.5 text-[0.6rem] text-base-content/60">
                                    {teamBadges(team, bw).map((code) => (
                                      <span
                                        key={code}
                                        title={
                                          glossary.find((g) => g.code === code)?.description ?? ''
                                        }
                                      >
                                        {code}
                                      </span>
                                    ))}
                                  </span>
                                </span>
                              </div>
                            </td>
                            {gamesRemain && (
                              <td>
                                {outlook ? (
                                  <SeasonOutlookBar
                                    teamName={team.teamName}
                                    outlook={outlook}
                                    bounds={bw}
                                    segments={outlookSegments}
                                    total={outlookTotal}
                                  />
                                ) : (
                                  '-'
                                )}
                              </td>
                            )}
                            {showDivisionColumn && <td>{team.divisionName ?? 'Unassigned'}</td>}
                            <td className="text-sm text-base-content/80">
                              {bw.label}
                              {bw.statCorrectionRisk && (
                                <span className="ml-1 text-[0.65rem] text-base-content/60">sc</span>
                              )}
                            </td>
                            <td>
                              <div className="flex items-center gap-2">
                                {team.userAvatarUrl && (
                                  <div className="avatar">
                                    <div className="w-8 rounded-full">
                                      <img src={team.userAvatarUrl} alt={team.ownerDisplayName} />
                                    </div>
                                  </div>
                                )}
                                <span>{team.ownerDisplayName}</span>
                              </div>
                            </td>
                            <td>
                              {formatRecord(team.record)}
                              {bw.statCorrectionRisk && (
                                <span className="ml-1 text-[0.65rem] text-base-content/60">sc</span>
                              )}
                            </td>
                            <td>{team.pointsFor.toFixed(2)}</td>
                            <td>{team.pointsAgainst.toFixed(2)}</td>
                            <td>{avgPoints.toFixed(2)}</td>
                            <td>{paPfRatio !== null ? paPfRatio.toFixed(2) : '-'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="card bg-base-200 mt-4">
                <div className="card-body p-4 space-y-1">
                  <h3 className="card-title text-sm">Standings Glossary</h3>
                  <ul className="text-sm leading-snug space-y-1">
                    {glossary.map((entry) => (
                      <li key={entry.code}>
                        <span className="font-semibold">{entry.code}</span> - {entry.description}
                      </li>
                    ))}
                  </ul>
                  {gamesRemain && simulation?.scheduleComplete && (
                    <p className="text-xs text-base-content/70 pt-2">
                      <span className="font-semibold">Outlook</span> splits{' '}
                      {simulation.runs.toLocaleString()} simulated finishes to the regular season by
                      where each team lands: <OutlookSegmentList segments={outlookSegments} />. Tap
                      a bar for the exact numbers and the overall playoff odds ({outlookTotal.label}
                      ).{' '}
                      {liveWeek
                        ? 'The current week uses live scores and Sleeper player projections. Later weeks use season scoring.'
                        : 'Remaining games use each team’s season scoring average and week-to-week swings.'}{' '}
                      Each finish is seeded by league rules: division winners, the next two records,
                      and the points-for seed. They are estimates, not guarantees; 100% and 0%
                      appear only once a result is mathematically settled.
                    </p>
                  )}
                  {gamesRemain && !oddsPending && !simulation?.scheduleComplete && (
                    <p className="text-xs text-base-content/70 pt-2" role="status">
                      Outlook odds are unavailable because Sleeper did not return every completed
                      score and remaining matchup.
                    </p>
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
