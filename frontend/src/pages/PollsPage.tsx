// frontend/src/pages/PollsPage.tsx
//
// Every league poll: open ones first, then upcoming, then closed. Polls are
// added to frontend/src/content/polls.json (docs/polls.md).

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getPolls } from '../api/polls';
import { STATUS_BADGES, STATUS_LABELS, pollClosingTime, pollWindow } from '../polls/format';
import type { PollStatus, PollsResponse } from '../polls/types';

type ListedPoll = PollsResponse['polls'][number];

const SECTIONS: {
  status: PollStatus;
  heading: string;
  order: (a: ListedPoll, b: ListedPoll) => number;
}[] = [
  // Closing soonest first.
  {
    status: 'open',
    heading: 'Open',
    order: (a, b) => pollClosingTime(a) - pollClosingTime(b),
  },
  // Opening soonest first.
  {
    status: 'upcoming',
    heading: 'Upcoming',
    order: (a, b) => Date.parse(a.opensAt) - Date.parse(b.opensAt),
  },
  // Most recently closed first.
  {
    status: 'closed',
    heading: 'Closed',
    order: (a, b) => pollClosingTime(b) - pollClosingTime(a),
  },
];

const votedLabel = (count: number): string =>
  count === 1 ? '1 team has voted' : `${count.toString()} teams have voted`;

export default function PollsPage() {
  const [polls, setPolls] = useState<ListedPoll[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPolls()
      .then((response) => {
        if (!cancelled) setPolls(response.polls);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error(err);
        setError(err instanceof Error ? err.message : 'Unknown error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Polls</h1>
        <p className="text-sm text-base-content/60">
          League votes and questions that happen outside Sleeper. Pick your team, vote, and change
          your vote any time before the poll closes. Voting is on the honor system, and votes are
          anonymous to the league: the site shows only how many teams have voted, and the totals
          once a poll closes.
        </p>
      </div>

      {!polls && !error && (
        <div className="flex justify-center py-10">
          <span className="loading loading-spinner loading-lg" />
        </div>
      )}

      {error && (
        <div className="alert alert-error">
          <span>Failed to load polls: {error}</span>
        </div>
      )}

      {polls?.length === 0 && (
        <div className="alert">
          No polls yet. When the league has something to vote on, it will be here.
        </div>
      )}

      {polls &&
        SECTIONS.map(({ status, heading, order }) => {
          const listed = polls.filter((poll) => poll.status === status).sort(order);
          if (listed.length === 0) return null;
          return (
            <section key={status} aria-labelledby={`polls-${status}`} className="space-y-3">
              <h2 id={`polls-${status}`} className="text-lg font-semibold">
                {heading}
              </h2>
              <ul className="space-y-3">
                {listed.map((poll) => (
                  <li key={poll.id}>
                    <Link
                      to={`/polls/${poll.id}`}
                      className="card bg-base-100 border border-base-300 hover:border-primary transition-colors"
                    >
                      <div className="card-body p-4 gap-1">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="card-title text-base">{poll.title}</h3>
                          <span className={`badge badge-sm shrink-0 ${STATUS_BADGES[poll.status]}`}>
                            {STATUS_LABELS[poll.status]}
                          </span>
                        </div>
                        <p className="text-sm text-base-content/70">{pollWindow(poll)}</p>
                        {poll.status !== 'upcoming' && (
                          <p className="text-xs text-base-content/60">
                            {votedLabel(poll.voteCount)}
                          </p>
                        )}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
    </div>
  );
}
