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

export function pollWindow(poll: PollWithStatus): string {
  if (poll.status === 'upcoming') return `Opens ${formatPollTime(poll.opensAt)}`;
  if (poll.status === 'open') return `Open until ${formatPollTime(poll.closesAt)}`;
  return `Closed ${formatPollTime(poll.closesAt)}`;
}

/** Blank lines separate a description's paragraphs. */
export const paragraphs = (text: string | undefined): string[] =>
  (text ?? '')
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
