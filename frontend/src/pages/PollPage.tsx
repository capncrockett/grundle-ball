// frontend/src/pages/PollPage.tsx
//
// One league poll: the ballot while it is open, how many teams have voted,
// and the results. Votes are anonymous: the polls function reports only the
// count and the answer totals, so this page cannot show which teams voted or
// how. The browser that cast a vote remembers it, so its voter can see it.

import { useCallback, useEffect, useRef, useState, type SubmitEvent } from 'react';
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
  answerLabel,
  formatPollTime,
  paragraphs,
  pollWindow,
} from '../polls/format';
import {
  readDeviceVote,
  rememberDeviceVote,
  rememberedTeam,
  votedBeforeClose,
  type DeviceVote,
} from '../polls/deviceVote';
import { own } from '../polls/own';
import type { PollAnswers, PollDetailResponse } from '../polls/types';
import { usePollRefresh } from '../polls/usePollRefresh';
import { mergeRostersAndUsersToTeams } from '../utils/sleeperTransforms';

const teamsVoted = (count: number, teamCount: number): string =>
  `${count.toString()} of ${teamCount.toString()} teams ${count === 1 ? 'has' : 'have'} voted.`;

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
  const [myVote, setMyVote] = useState<DeviceVote | null>(null);

  // Requests for the poll can overlap (a return to the tab, a refused vote,
  // the closing time) and finish in any order. Only the newest one's answer
  // is shown, so an older reply cannot reopen a poll that has closed.
  const latestRequest = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++latestRequest.current;
    const next = await getPoll(pollId);
    if (request === latestRequest.current) setDetail(next);
  }, [pollId]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const request = ++latestRequest.current;
      try {
        const [poll, league, users, rosters] = await Promise.all([
          getPoll(pollId),
          getLeague(LEAGUE_ID),
          getLeagueUsers(LEAGUE_ID),
          getLeagueRosters(LEAGUE_ID),
        ]);
        if (cancelled) return;
        if (request === latestRequest.current) setDetail(poll);
        const mine = readDeviceVote(poll.poll);
        setMyVote(mine);
        setAnswers(mine?.answers ?? {});
        if (mine) setRosterId(mine.rosterId);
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

  usePollRefresh(detail, refresh);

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

  const { poll, voteCount, results } = detail;
  const teamsById = new Map(teams.map((team) => [team.sleeperRosterId, team]));
  const selectedTeam = rosterId !== null ? teamsById.get(rosterId) : undefined;
  const myTeam = myVote ? teamsById.get(myVote.rosterId) : undefined;
  const changingMyVote = myVote !== null && myVote.rosterId === rosterId;
  const complete = poll.questions.every((question) => (own(answers, question.id) ?? []).length > 0);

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
      // The poll may have closed or changed since the page loaded.
      await refresh().catch((refreshErr: unknown) => {
        console.error(refreshErr);
      });
      return;
    }
    const vote = { rosterId: selectedTeam.sleeperRosterId, votedAt, answers };
    rememberDeviceVote(poll.id, vote);
    setMyVote(vote);
    setRecorded({ teamName: selectedTeam.teamName, votedAt });
    // The vote is in; a failed refresh only leaves the vote count a step behind.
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
                Pick your own team: voting is on the honor system. Votes are anonymous to the
                league: the site shows only how many teams have voted, and the totals once the poll
                closes. Your IP address is recorded with your vote for auditing purposes.
              </span>
            </label>
            {myVote && !recorded && (
              <p className="text-sm" role="status">
                You voted from this device as {myTeam?.teamName ?? 'your team'},{' '}
                {formatPollTime(myVote.votedAt)}. Voting again replaces that vote until the poll
                closes.
              </p>
            )}
            {poll.questions.map((question) => (
              <PollQuestionField
                key={question.id}
                question={question}
                value={own(answers, question.id) ?? []}
                onChange={(next) => {
                  setAnswers((current) => ({ ...current, [question.id]: next }));
                  setRecorded(null);
                }}
                teamCount={poll.teamCount}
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
                {submitting ? 'Submitting...' : changingMyVote ? 'Change vote' : 'Submit vote'}
              </button>
            </div>
          </div>
        </form>
      )}

      {poll.status !== 'open' && submitError && (
        <div className="alert alert-error" role="alert">
          <span>Your vote was not recorded: {submitError}</span>
        </div>
      )}

      {poll.status === 'closed' && myVote && (
        <section aria-labelledby="my-vote" className="card bg-base-100 border border-base-300">
          <div className="card-body p-4 gap-2">
            <h2 id="my-vote" className="card-title text-lg">
              Your vote from this device
            </h2>
            <p className="text-sm">
              As {myTeam?.teamName ?? 'your team'}, {formatPollTime(myVote.votedAt)}.{' '}
              {votedBeforeClose(poll, myVote.votedAt)
                ? 'If your team voted again from another device before the poll closed, that vote counted instead.'
                : 'It came in after the poll closed, so it was not counted.'}
            </p>
            <dl className="text-sm space-y-1">
              {poll.questions.map((question) => (
                <div key={question.id}>
                  <dt className="font-medium">{question.prompt}</dt>
                  <dd className="text-base-content/80">
                    {(own(myVote.answers, question.id) ?? [])
                      .map((answer) => answerLabel(question, answer))
                      .join(', ') || 'No answer'}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}

      {poll.status !== 'upcoming' && (
        <p className="text-sm font-medium">{teamsVoted(voteCount, poll.teamCount)}</p>
      )}

      {results ? (
        <PollResults poll={poll} results={results} voteCount={voteCount} />
      ) : (
        poll.status === 'open' && (
          <p className="text-sm text-base-content/70">
            {poll.closesAt === undefined
              ? 'The totals appear once every team has voted.'
              : `The totals appear when the poll closes: ${formatPollTime(poll.closesAt)}, or once every team has voted.`}
          </p>
        )
      )}
    </div>
  );
}
