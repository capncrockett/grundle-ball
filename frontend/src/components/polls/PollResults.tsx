// frontend/src/components/polls/PollResults.tsx
//
// How each team voted, question by question. Shown once a poll closes, or
// while it is open when the poll sets resultsWhileOpen.

import type { Team } from '../../models/fantasy';
import { tallyChoice, tallyYesNo } from '../../polls/tally';
import type { Ballot, PollQuestion, PollWithStatus } from '../../polls/types';

type Row = { label: string; rosterIds: number[]; note?: string; leading?: boolean };

function ResultRows({ rows, teamName }: { rows: Row[]; teamName: (rosterId: number) => string }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {rows.map((row) => (
        <li key={row.label}>
          <span className="font-semibold">
            {row.label} ({row.rosterIds.length})
          </span>
          {row.leading && <span className="badge badge-sm badge-primary ml-2">Most votes</span>}
          {row.note && <span className="text-xs text-base-content/60"> {row.note}</span>}
          {row.rosterIds.length > 0 && (
            <span className="block text-base-content/70">
              {row.rosterIds.map(teamName).join(', ')}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

const DELEGATED_NOTES = {
  yes: 'counted as Yes',
  no: 'counted as No',
  tie: 'not counted: Yes and No are tied',
} as const;

function QuestionResult({
  question,
  ballots,
  open,
  leagueRosterIds,
  teamName,
}: {
  question: PollQuestion;
  ballots: Ballot[];
  open: boolean;
  leagueRosterIds: number[];
  teamName: (rosterId: number) => string;
}) {
  const voted = new Set(ballots.map((ballot) => ballot.rosterId));
  const missing: Row = {
    label: open ? 'Not voted yet' : 'Did not vote',
    rosterIds: leagueRosterIds.filter((rosterId) => !voted.has(rosterId)),
  };

  if (question.type === 'yes-no') {
    const tally = tallyYesNo(question, ballots, leagueRosterIds);
    const rows: Row[] = [
      { label: 'Yes', rosterIds: tally.yes },
      { label: 'No', rosterIds: tally.no },
      ...(question.withMajority
        ? [
            {
              label: "I'm with the majority",
              rosterIds: tally.withMajority,
              note:
                tally.withMajority.length > 0
                  ? DELEGATED_NOTES[tally.delegatedTo ?? 'tie']
                  : undefined,
            },
          ]
        : []),
      missing,
    ];
    return (
      <>
        <p className="font-semibold">
          {open
            ? `So far ${tally.effectiveYes.toString()}-${tally.effectiveNo.toString()}; ${tally.required.toString()} needed to pass`
            : tally.summary}
        </p>
        <ResultRows rows={rows} teamName={teamName} />
      </>
    );
  }

  const tally = tallyChoice(question, ballots, leagueRosterIds);
  const leaders = new Set(tally.leaders.map((option) => option.id));
  return (
    <ResultRows
      rows={[
        ...tally.options.map(({ option, rosterIds }) => ({
          label: option.label,
          rosterIds,
          leading: leaders.has(option.id),
        })),
        missing,
      ]}
      teamName={teamName}
    />
  );
}

type PollResultsProps = { poll: PollWithStatus; ballots: Ballot[]; teams: Team[] };

export function PollResults({ poll, ballots, teams }: PollResultsProps) {
  const leagueRosterIds = teams.map((team) => team.sleeperRosterId);
  const names = new Map(teams.map((team) => [team.sleeperRosterId, team.teamName]));
  const teamName = (rosterId: number) => names.get(rosterId) ?? `Roster ${rosterId.toString()}`;
  const leagueBallots = ballots.filter((ballot) => names.has(ballot.rosterId));

  return (
    <section aria-labelledby="poll-results" className="space-y-3">
      <h2 id="poll-results" className="text-lg font-semibold">
        {poll.status === 'open' ? 'Votes so far' : 'Results'}
      </h2>
      {poll.questions.map((question) => (
        <div key={question.id} className="card bg-base-100 border border-base-300">
          <div className="card-body p-4 gap-2">
            <h3 className="font-medium">{question.prompt}</h3>
            <QuestionResult
              question={question}
              ballots={leagueBallots}
              open={poll.status === 'open'}
              leagueRosterIds={leagueRosterIds}
              teamName={teamName}
            />
          </div>
        </div>
      ))}
    </section>
  );
}
