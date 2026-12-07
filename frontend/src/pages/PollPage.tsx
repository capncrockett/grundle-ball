// frontend/src/pages/PollPage.tsx
//
// One league poll: the ballot while it is open, who has voted and when, and
// the results. Teams are picked on trust, so the page shows every team's
// latest vote time; a vote cast under the wrong team stands out.

import { useCallback, useEffect, useState, type SubmitEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getPoll, submitVote } from '../api/polls';
import { getLeague, getLeagueRosters, getLeagueUsers } from '../api/sleeper';
import { PollQuestionField } from '../components/polls/PollQuestionField';
import { PollResults } from '../components/polls/PollResults';
import { LEAGUE_ID } from '../config/league';
import type { Team } from '../models/fantasy';
import {
  STATUS_BADGES,
  STATUS_LABELS,
  formatPollTime,
  paragraphs,
  pollWindow,
} from '../polls/format';
import type { PollAnswers, PollDetailResponse } from '../polls/types';
import { mergeRostersAndUsersToTeams } from '../utils/sleeperTransforms';

/** The team this browser last voted as, offered first next time. */
export const POLL_TEAM_STORAGE_KEY = 'grundle-ball:poll-team';

function rememberedTeam(): number | null {
  try {
    const stored = Number(window.localStorage.getItem(POLL_TEAM_STORAGE_KEY));
    return Number.isInteger(stored) && stored > 0 ? stored : null;
  } catch {
    return null;
  }
}

const changesNote = (changes: number): string =>
  changes === 0 ? '' : changes === 1 ? ' (changed once)' : ` (changed ${changes.toString()} times)`;

export default function PollPage() {
  const { pollId = '' } = useParams();
  const [detail, setDetail] = useState<PollDetailResponse | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [rosterId, setRosterId] = useState<number | null>(rememberedTeam);
  const [answers, setAnswers] = useState<PollAnswers>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [recorded, setRecorded] = useState<{ teamName: string; votedAt: string } | null>(null);

  const refresh = useCallback(async () => {
    setDetail(await getPoll(pollId));
  }, [pollId]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [poll, league, users, rosters] = await Promise.all([
          getPoll(pollId),
          getLeague(LEAGUE_ID),
          getLeagueUsers(LEAGUE_ID),
          getLeagueRosters(LEAGUE_ID),
        ]);
        if (cancelled) return;
        setDetail(poll);
        setTeams(
          mergeRostersAndUsersToTeams(rosters, users, league).sort((a, b) =>
            a.teamName.localeCompare(b.teamName),
          ),
        );
      } catch (err) {
        if (cancelled) return;
        console.error(err);
        setError(err instanceof Error ? err.message : 'Unknown error');
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [pollId]);

  if (error) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
        <Link to="/polls" className="link text-sm">
          All polls
        </Link>
        <div className="alert alert-error">
          <span>Failed to load the poll: {error}</span>
        </div>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="flex justify-center py-16">
        <span className="loading loading-spinner loading-lg" />
      </div>
    );
  }

  const { poll, ballots, resultsVisible } = detail;
  const teamsById = new Map(teams.map((team) => [team.sleeperRosterId, team]));
  // In the order teams voted.
  const leagueBallots = ballots
    .filter((ballot) => teamsById.has(ballot.rosterId))
    .sort((a, b) => Date.parse(a.votedAt) - Date.parse(b.votedAt));
  const votedIds = new Set(leagueBallots.map((ballot) => ballot.rosterId));
  const waiting = teams.filter((team) => !votedIds.has(team.sleeperRosterId));
  const selectedTeam = rosterId !== null ? teamsById.get(rosterId) : undefined;
  const selectedBallot = leagueBallots.find((ballot) => ballot.rosterId === rosterId);
  const complete = poll.questions.every((question) => (answers[question.id] ?? []).length > 0);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTeam || !complete) return;
    setSubmitting(true);
    setSubmitError(null);
    setRecorded(null);
    let votedAt: string;
    try {
      ({ votedAt } = await submitVote({
        pollId: poll.id,
        rosterId: selectedTeam.sleeperRosterId,
        answers,
      }));
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unknown error');
      setSubmitting(false);
      return;
    }
    try {
      window.localStorage.setItem(POLL_TEAM_STORAGE_KEY, selectedTeam.sleeperRosterId.toString());
    } catch {
      // Remembering the team is a convenience; the vote counts without it.
    }
    setRecorded({ teamName: selectedTeam.teamName, votedAt });
    // The vote is in; a failed refresh only leaves the turnout list a step behind.
    await refresh().catch((err: unknown) => {
      console.error(err);
    });
    setSubmitting(false);
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      <div className="space-y-2">
        <Link to="/polls" className="link text-sm">
          All polls
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold">{poll.title}</h1>
          <span className={`badge ${STATUS_BADGES[poll.status]}`}>
            {STATUS_LABELS[poll.status]}
          </span>
        </div>
        <p className="text-sm text-base-content/70">{pollWindow(poll)}</p>
        {paragraphs(poll.description).map((paragraph) => (
          <p key={paragraph} className="text-sm leading-relaxed">
            {paragraph}
          </p>
        ))}
      </div>

      {poll.status === 'upcoming' && (
        <section aria-labelledby="poll-questions" className="space-y-2">
          <div className="alert alert-info">
            <span>Voting opens {formatPollTime(poll.opensAt)}.</span>
          </div>
          <h2 id="poll-questions" className="text-lg font-semibold">
            Questions
          </h2>
          <ul className="list-disc pl-5 text-sm space-y-1">
            {poll.questions.map((question) => (
              <li key={question.id}>{question.prompt}</li>
            ))}
          </ul>
        </section>
      )}

      {poll.status === 'open' && (
        <form
          className="card bg-base-100 border border-base-300"
          aria-labelledby="poll-ballot"
          onSubmit={(event) => {
            void onSubmit(event);
          }}
        >
          <div className="card-body p-4 gap-4">
            <h2 id="poll-ballot" className="card-title text-lg">
              Your vote
            </h2>
            <label className="fieldset gap-1">
              <span className="fieldset-legend text-base">Your team</span>
              <select
                className="select w-full max-w-sm"
                value={selectedTeam ? selectedTeam.sleeperRosterId.toString() : ''}
                onChange={(event) => {
                  setRosterId(event.target.value ? Number(event.target.value) : null);
                  setRecorded(null);
                }}
              >
                <option value="">Choose your team</option>
                {teams.map((team) => (
                  <option key={team.sleeperRosterId} value={team.sleeperRosterId}>
                    {team.teamName} ({team.ownerDisplayName})
                  </option>
                ))}
              </select>
              <span className="text-xs text-base-content/60">
                Pick your own team. Everyone can see which teams have voted and when.
              </span>
            </label>
            {selectedBallot && (
              <p className="text-sm" role="status">
                {selectedTeam?.teamName} voted {formatPollTime(selectedBallot.votedAt)}. Voting
                again replaces that vote until the poll closes.
              </p>
            )}
            {poll.questions.map((question) => (
              <PollQuestionField
                key={question.id}
                question={question}
                value={answers[question.id] ?? []}
                onChange={(next) => {
                  setAnswers((current) => ({ ...current, [question.id]: next }));
                  setRecorded(null);
                }}
                teamCount={teams.length}
              />
            ))}
            {submitError && (
              <div className="alert alert-error" role="alert">
                <span>Your vote was not recorded: {submitError}</span>
              </div>
            )}
            {recorded && (
              <div className="alert alert-success" role="status">
                <span>
                  Vote recorded for {recorded.teamName}, {formatPollTime(recorded.votedAt)}.
                </span>
              </div>
            )}
            <div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!selectedTeam || !complete || submitting}
              >
                {submitting ? 'Submitting...' : selectedBallot ? 'Change vote' : 'Submit vote'}
              </button>
            </div>
          </div>
        </form>
      )}

      {poll.status !== 'upcoming' && (
        <section aria-labelledby="poll-turnout" className="space-y-2">
          <h2 id="poll-turnout" className="text-lg font-semibold">
            Who has voted ({leagueBallots.length} of {teams.length})
          </h2>
          {leagueBallots.length > 0 ? (
            <ul className="text-sm space-y-1">
              {leagueBallots.map((ballot) => (
                <li key={ballot.rosterId}>
                  <span className="font-medium">{teamsById.get(ballot.rosterId)?.teamName}</span>{' '}
                  <span className="text-base-content/60">
                    {formatPollTime(ballot.votedAt)}
                    {changesNote(ballot.changes)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-base-content/60">No votes yet.</p>
          )}
          {poll.status === 'open' && waiting.length > 0 && (
            <p className="text-sm text-base-content/70">
              <span className="font-medium">Waiting on:</span>{' '}
              {waiting.map((team) => team.teamName).join(', ')}
            </p>
          )}
        </section>
      )}

      {resultsVisible ? (
        <PollResults poll={poll} ballots={leagueBallots} teams={teams} />
      ) : (
        poll.status === 'open' && (
          <p className="text-sm text-base-content/70">
            {poll.closesAt === undefined
              ? 'How each team voted appears once every team has voted.'
              : `How each team voted appears when the poll closes, ${formatPollTime(poll.closesAt)}.`}
          </p>
        )
      )}
    </div>
  );
}
