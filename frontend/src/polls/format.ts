// frontend/src/polls/format.ts
//
// How polls read on the page: times in the reader's own time zone, and each
// poll's voting window and status.

import type { PollStatus, PollWithStatus } from './types';

const timeFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

/** Such as "Sat, Dec 13, 9:00 PM PST", in the reader's time zone. */
export const formatPollTime = (iso: string): string => timeFormat.format(new Date(iso));

export const STATUS_LABELS: Record<PollStatus, string> = {
  upcoming: 'Upcoming',
  open: 'Open',
  closed: 'Closed',
};

export const STATUS_BADGES: Record<PollStatus, string> = {
  upcoming: 'badge-info',
  open: 'badge-success',
  closed: 'badge-ghost',
};

/** When a poll closes or closed, for ordering; polls without closesAt sort after dated ones. */
export const pollClosingTime = (poll: PollWithStatus): number => {
  const closing = poll.closedAt ?? poll.closesAt;
  return closing === undefined ? Number.MAX_SAFE_INTEGER : Date.parse(closing);
};

export function pollWindow(poll: PollWithStatus): string {
  if (poll.status === 'upcoming') return `Opens ${formatPollTime(poll.opensAt)}`;
  if (poll.status === 'open') {
    return poll.closesAt === undefined
      ? 'Open until every team has voted'
      : `Open until ${formatPollTime(poll.closesAt)}, or until every team has voted`;
  }
  const closedAt = poll.closedAt ?? poll.closesAt;
  return closedAt === undefined ? 'Closed' : `Closed ${formatPollTime(closedAt)}`;
}

/** Blank lines separate a description's paragraphs. */
export const paragraphs = (text: string | undefined): string[] =>
  (text ?? '')
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
