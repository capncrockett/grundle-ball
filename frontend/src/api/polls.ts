// frontend/src/api/polls.ts
//
// The site's own polls function (api/polls.ts at the repository root).

import type {
  PollDetailResponse,
  PollErrorResponse,
  PollsResponse,
  VoteRequest,
  VoteResponse,
} from '../polls/types';

// Absolute, from the page's own origin, so it also works where fetch needs a full URL.
const pollsUrl = (id?: string): string => {
  const url = new URL('/api/polls', window.location.origin);
  if (id !== undefined) url.searchParams.set('id', id);
  return url.toString();
};

/** The function's own message when it sent one, otherwise the HTTP status. */
async function readJson<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => null)) as T | PollErrorResponse | null;
  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
        ? body.error
        : `Polls request failed (${response.status.toString()})`;
    throw new Error(message);
  }
  if (body === null) throw new Error('Polls response could not be read');
  return body as T;
}

export async function getPolls(): Promise<PollsResponse> {
  return readJson<PollsResponse>(await fetch(pollsUrl(), { cache: 'no-store' }));
}

export async function getPoll(id: string): Promise<PollDetailResponse> {
  return readJson<PollDetailResponse>(await fetch(pollsUrl(id), { cache: 'no-store' }));
}

export async function submitVote(vote: VoteRequest): Promise<VoteResponse> {
  return readJson<VoteResponse>(
    await fetch(pollsUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(vote),
    }),
  );
}
