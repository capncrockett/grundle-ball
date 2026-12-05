// frontend/src/pages/SisterLeaguePage.tsx
//
// Public, unlisted /sister-league page for the Sister League, a separate
// ESPN-hosted league (not the Grundle League). It renders the checked-in
// snapshot from `npm run sister:update`; it never calls ESPN from the
// browser. Odds come from a deterministic in-browser simulation of the
// remaining schedule (see sisterLeague/projections.ts).

import { useMemo } from 'react';
import {
  OutlookKey,
  OutlookSegmentList,
  SeasonOutlookBar,
} from '../components/common/SeasonOutlookBar';
import { playoffOutlookSegments, playoffOutlookTotal } from '../components/common/outlookSegments';
import { SisterLeagueRacePanel } from '../components/sisterLeague/SisterLeagueRacePanel';
import sisterLeagueData from '../data/sisterLeagueSnapshot.json';
import { computeTeamScoring, leagueMedianScore, simulateSeason } from '../sisterLeague/projections';
import { buildSisterLeagueRaces } from '../sisterLeague/races';
import {
  computeSisterLeagueSeedRanges,
  type SisterLeagueSnapshot,
  type SisterLeagueSeedRange,
} from '../sisterLeague/sisterLeague';

const DEFAULT_SNAPSHOT: SisterLeagueSnapshot = sisterLeagueData;

const formatSnapshotTime = (value: string): string => {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'an unknown time';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed);
};

const formatRecord = (wins: number, losses: number, ties: number): string =>
  ties > 0
    ? `${wins.toString()}-${losses.toString()}-${ties.toString()}`
    : `${wins.toString()}-${losses.toString()}`;

const StatusBadge = ({ range }: { range: SisterLeagueSeedRange }) => {
  if (range.clinched) return <span className="badge badge-success badge-sm">Clinched</span>;
  if (range.eliminated) return <span className="badge badge-ghost badge-sm">Out</span>;
  return null;
};

type SisterLeaguePageProps = {
  snapshot?: SisterLeagueSnapshot;
  simulationRuns?: number;
};

export function SisterLeaguePage({
  snapshot = DEFAULT_SNAPSHOT,
  simulationRuns = 10000,
}: SisterLeaguePageProps) {
  const ranges = useMemo(
    () => new Map(computeSisterLeagueSeedRanges(snapshot).map((range) => [range.teamId, range])),
    [snapshot],
  );
  const teams = useMemo(
    () => [...snapshot.teams].sort((a, b) => a.seed - b.seed),
    [snapshot.teams],
  );
  const teamsById = useMemo(() => new Map(teams.map((team) => [team.id, team])), [teams]);
  const scoring = useMemo(() => computeTeamScoring(snapshot), [snapshot]);
  const simulation = useMemo(
    () => simulateSeason(snapshot, { runs: simulationRuns }),
    [snapshot, simulationRuns],
  );
  const races = useMemo(
    () => buildSisterLeagueRaces(snapshot, simulation, scoring, ranges),
    [snapshot, simulation, scoring, ranges],
  );
  const medianScore = useMemo(() => leagueMedianScore(snapshot), [snapshot]);
  const week = Math.min(snapshot.currentMatchupPeriod, snapshot.regularSeasonWeeks);
  const byeCount = snapshot.playoffByeCount;
  const seasonOver = snapshot.teams.every(
    (team) => team.wins + team.losses + team.ties >= snapshot.regularSeasonWeeks,
  );
  const outlookSegments = useMemo(
    () =>
      playoffOutlookSegments({
        teamCount: snapshot.teams.length,
        playoffTeams: snapshot.playoffTeamCount,
        byeSeeds: byeCount,
        outLabel: 'Consolation',
      }),
    [snapshot.teams.length, snapshot.playoffTeamCount, byeCount],
  );
  const outlookTotal = playoffOutlookTotal(snapshot.playoffTeamCount);

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      <div className="mb-4">
        <span className="badge badge-accent badge-sm mb-1">Sister League</span>
        <h1 className="text-2xl font-bold">{snapshot.leagueName}</h1>
        <p className="text-sm text-base-content/70">
          ESPN snapshot, week {week.toString()} of {snapshot.regularSeasonWeeks.toString()}. Top{' '}
          {snapshot.playoffTeamCount.toString()} make the playoffs
          {byeCount > 0 ? ` and the top ${byeCount.toString()} get a first-round bye` : ''}. Updated{' '}
          {formatSnapshotTime(snapshot.fetchedAt)}.
        </p>
      </div>

      {!simulation.scheduleComplete && (
        <div className="alert alert-warning mb-4" role="alert">
          The remaining schedule is incomplete. Playoff odds and race updates are unavailable; B-W
          shows conservative bounds until the schedule is restored.
        </div>
      )}

      {!seasonOver && <OutlookKey segments={outlookSegments} />}
      <div className="overflow-auto overscroll-x-contain touch-pan-x touch-pan-y border border-base-300 rounded-lg bg-base-100">
        {/* Tighter cells on phones keep Seed, Team and the whole Outlook bar on screen. */}
        <table
          className="table table-zebra w-full max-sm:[&_td]:px-2 max-sm:[&_th]:px-2"
          aria-label="Standings"
        >
          <thead>
            <tr>
              <th>Seed</th>
              <th>Team</th>
              {!seasonOver && (
                <th title="Where each team's simulated finishes land. Tap a bar for the numbers.">
                  Outlook
                </th>
              )}
              <th>Record</th>
              <th className="text-right">PF</th>
              <th className="text-center">B-W</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {teams.map((team) => {
              const range = ranges.get(team.id);
              const outlook = simulation.outlooks.get(team.id);
              const isCutLine = team.seed === snapshot.playoffTeamCount;
              return (
                <tr key={team.id} className={isCutLine ? 'border-b-2 border-b-primary' : undefined}>
                  <td className="font-semibold">{team.seed}</td>
                  <td>{team.name}</td>
                  {!seasonOver && (
                    <td>
                      {outlook && range ? (
                        <SeasonOutlookBar
                          teamName={team.name}
                          outlook={outlook}
                          bounds={range}
                          segments={outlookSegments}
                          total={outlookTotal}
                        />
                      ) : (
                        '-'
                      )}
                    </td>
                  )}
                  <td className="whitespace-nowrap">
                    {formatRecord(team.wins, team.losses, team.ties)}
                  </td>
                  <td className="text-right tabular-nums">{team.pointsFor.toFixed(2)}</td>
                  <td className="text-center font-mono">{range?.label ?? '-'}</td>
                  <td>{range && <StatusBadge range={range} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {races.bubble && (
        <SisterLeagueRacePanel
          heading="Bubble Watch"
          description={`Teams still fighting over the top ${snapshot.playoffTeamCount.toString()}. Tap a team for what has to break their way.`}
          race={races.bubble}
          teamsById={teamsById}
          scoring={scoring}
        />
      )}
      {races.bye && (
        <SisterLeagueRacePanel
          heading="Bye Chase"
          description={`Teams still in the hunt for the top ${byeCount.toString()} seeds and a first-round bye.`}
          race={races.bye}
          teamsById={teamsById}
          scoring={scoring}
        />
      )}

      <section className="mt-6" aria-label="Season scoring">
        <h2 className="text-lg font-bold">Season Scoring</h2>
        <p className="text-xs text-base-content/70 mb-2">
          Weekly scores from completed games. League median week: {medianScore.toFixed(1)}.
        </p>
        <div className="overflow-auto overscroll-x-contain touch-pan-x touch-pan-y border border-base-300 rounded-lg bg-base-100">
          <table className="table table-zebra table-sm w-full">
            <thead>
              <tr>
                <th>Team</th>
                <th className="text-right">Avg</th>
                <th className="text-right">Median</th>
                <th className="text-right">High</th>
                <th className="text-right">Low</th>
              </tr>
            </thead>
            <tbody>
              {[...scoring.values()]
                .sort((a, b) => b.average - a.average)
                .map((entry) => (
                  <tr key={entry.teamId}>
                    <td>{teamsById.get(entry.teamId)?.name ?? entry.teamId}</td>
                    <td className="text-right tabular-nums">{entry.average.toFixed(1)}</td>
                    <td className="text-right tabular-nums">{entry.median.toFixed(1)}</td>
                    <td className="text-right tabular-nums">{entry.high.toFixed(1)}</td>
                    <td className="text-right tabular-nums">{entry.low.toFixed(1)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="mt-4 text-xs text-base-content/70 space-y-1">
        {!seasonOver && simulation.scheduleComplete && (
          <p>
            <span className="font-semibold">Outlook</span> splits {simulation.runs.toLocaleString()}{' '}
            simulated finishes to the regular season by where each team lands:{' '}
            <OutlookSegmentList segments={outlookSegments} />. Tap a bar for the exact numbers and
            the overall playoff odds ({outlookTotal.label}). Each remaining game is played out with
            every team scoring around its own season average (nudged slightly toward the league
            average) with its own week-to-week swings. They are estimates, not guarantees; 100% and
            0% appear only once a result is mathematically settled.
          </p>
        )}
        <p>
          <span className="font-semibold">B-W</span>{' '}
          {simulation.scheduleComplete
            ? 'is the best and worst final seed still possible under the remaining schedule. Every remaining game is a win or a loss against the team actually scheduled, so two teams that play each other cannot both win or both lose.'
            : 'shows conservative best and worst final seeds without assuming who plays whom.'}{' '}
          Seeds go by record, then total points scored; since points are not final, a tied record
          counts in the team&apos;s favor for its best seed and against it for its worst.
        </p>
        <p>The line under seed {snapshot.playoffTeamCount.toString()} marks the playoff cut.</p>
        <p>This league is hosted on ESPN and is not part of the Grundle League.</p>
      </div>
    </div>
  );
}

export default SisterLeaguePage;
