// frontend/src/components/polls/PollResults.tsx
//
// How the league voted, question by question. Votes are anonymous, so this
// shows totals only, never which team chose what. Shown once a poll closes,
// or while it is open when the poll sets resultsWhileOpen.

import { own } from '../../polls/own';
import { tallyChoice, tallyYesNo } from '../../polls/tally';
import type { PollCounts, PollQuestion, PollWithStatus } from '../../polls/types';

type Row = { label: string; votes: number; note?: string; leading?: boolean };

const teamsLabel = (votes: number): string =>
  votes === 1 ? '1 team' : `${votes.toString()} teams`;

function ResultRows({ rows }: { rows: Row[] }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {rows.map((row) => (
        <li key={row.label}>
          <span className="font-semibold">{row.label}:</span> {teamsLabel(row.votes)}
          {row.leading && <span className="badge badge-sm badge-primary ml-2">Most votes</span>}
          {row.note && <span className="text-xs text-base-content/60"> ({row.note})</span>}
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
  counts,
  open,
  teamCount,
  voteCount,
}: {
  question: PollQuestion;
  counts: PollCounts[string];
  open: boolean;
  teamCount: number;
  voteCount: number;
}) {
  const missing: Row = {
    label: open ? 'Not voted yet' : 'Did not vote',
    votes: Math.max(teamCount - voteCount, 0),
  };

  if (question.type === 'yes-no') {
    const tally = tallyYesNo(question, counts, teamCount);
    const rows: Row[] = [
      { label: 'Yes', votes: tally.yes },
      { label: 'No', votes: tally.no },
      ...(question.withMajority
        ? [
            {
              label: "I'm with the majority",
              votes: tally.withMajority,
              note:
                tally.withMajority > 0 ? DELEGATED_NOTES[tally.delegatedTo ?? 'tie'] : undefined,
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
        <ResultRows rows={rows} />
      </>
    );
  }

  const tally = tallyChoice(question, counts);
  const leaders = new Set(tally.leaders.map((option) => option.id));
  return (
    <ResultRows
      rows={[
        ...tally.options.map(({ option, votes }) => ({
          label: option.label,
          votes,
          leading: leaders.has(option.id),
        })),
        missing,
      ]}
    />
  );
}

type PollResultsProps = { poll: PollWithStatus; results: PollCounts; voteCount: number };

export function PollResults({ poll, results, voteCount }: PollResultsProps) {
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
              counts={own(results, question.id) ?? {}}
              open={poll.status === 'open'}
              teamCount={poll.teamCount}
              voteCount={voteCount}
            />
          </div>
        </div>
      ))}
    </section>
  );
}
