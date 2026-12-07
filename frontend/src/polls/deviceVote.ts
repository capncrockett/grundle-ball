// frontend/src/polls/deviceVote.ts
//
// What this browser remembers about its own votes. Votes are anonymous, so
// the polls function never says whether a team has voted; the browser that
// cast a vote keeps it, so its voter can see and change it there. Nothing
// here leaves the device.

import { own } from './own';
import type { Poll, PollAnswers, PollWithStatus } from './types';

/** The team this browser last voted as, offered first next time. */
export const POLL_TEAM_STORAGE_KEY = 'grundle-ball:poll-team';

export const pollVoteStorageKey = (pollId: string): string => `grundle-ball:poll-vote:${pollId}`;

/** The vote this browser last cast in a poll. */
export type DeviceVote = { rosterId: number; votedAt: string; answers: PollAnswers };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function rememberedTeam(): number | null {
  try {
    const stored = Number(window.localStorage.getItem(POLL_TEAM_STORAGE_KEY));
    return Number.isInteger(stored) && stored > 0 ? stored : null;
  } catch {
    return null;
  }
}

export function readDeviceVote(poll: Poll): DeviceVote | null {
  try {
    const stored: unknown = JSON.parse(
      window.localStorage.getItem(pollVoteStorageKey(poll.id)) ?? 'null',
    );
    if (!isRecord(stored)) return null;
    const { rosterId, votedAt, answers } = stored;
    if (typeof rosterId !== 'number' || typeof votedAt !== 'string' || !isRecord(answers)) {
      return null;
    }
    // Only answers to this poll's questions, in case its questions changed.
    const kept: PollAnswers = {};
    for (const question of poll.questions) {
      const chosen = own(answers, question.id);
      if (Array.isArray(chosen) && chosen.every((value) => typeof value === 'string')) {
        kept[question.id] = chosen;
      }
    }
    return { rosterId, votedAt, answers: kept };
  } catch {
    return null;
  }
}

export function rememberDeviceVote(pollId: string, vote: DeviceVote) {
  try {
    window.localStorage.setItem(POLL_TEAM_STORAGE_KEY, vote.rosterId.toString());
    window.localStorage.setItem(pollVoteStorageKey(pollId), JSON.stringify(vote));
  } catch {
    // Remembering is a convenience; the vote counts without it.
  }
}

/**
 * Whether a vote cast at votedAt (the server's time) came in before the poll
 * closed, as the polls function counts: before closesAt, and no later than
 * the moment the last team voted.
 */
export function votedBeforeClose(poll: PollWithStatus, votedAt: string): boolean {
  const at = Date.parse(votedAt);
  if (poll.closesAt !== undefined && at >= Date.parse(poll.closesAt)) return false;
  return poll.closedAt === undefined || at <= Date.parse(poll.closedAt);
}
