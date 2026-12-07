// frontend/src/polls/usePollRefresh.ts
//
// Keeps an open poll page current. The page fetches the poll once; this
// fetches it again when the poll is due to open or reach closesAt, and when
// the tab comes back into view. A poll also closes once every team has voted,
// which no clock predicts: coming back to the tab, or a refused vote (the
// page refreshes after one), picks that up. There is no polling on a timer,
// since each refresh lists the poll's ballots in Blob.

import { useEffect } from 'react';
import type { PollDetailResponse } from './types';

/** After a boundary, so the server's clock has passed it too. */
const BOUNDARY_SLACK_MS = 250;
/** setTimeout's limit, about 24.8 days; a later boundary waits for a return to the tab. */
const MAX_TIMER_MS = 2 ** 31 - 1;
/** Coming back to the tab refreshes at most this often. */
export const RETURN_REFRESH_MIN_MS = 30_000;

/**
 * How long until the poll opens, or reaches closesAt while open, measured on
 * the server's clock (detail.now) so a wrong device clock does not matter.
 * Null when no clock boundary is ahead.
 */
export function nextBoundaryDelay(detail: PollDetailResponse): number | null {
  const { poll } = detail;
  const boundary =
    poll.status === 'upcoming' ? poll.opensAt : poll.status === 'open' ? poll.closesAt : undefined;
  if (boundary === undefined) return null;
  const delay = Date.parse(boundary) - Date.parse(detail.now) + BOUNDARY_SLACK_MS;
  return delay > MAX_TIMER_MS ? null : Math.max(delay, 0);
}

export function usePollRefresh(detail: PollDetailResponse | null, refresh: () => Promise<void>) {
  useEffect(() => {
    if (!detail) return;
    const delay = nextBoundaryDelay(detail);
    if (delay === null) return;
    const timer = window.setTimeout(() => {
      refresh().catch((err: unknown) => {
        console.error(err);
      });
    }, delay);
    return () => {
      window.clearTimeout(timer);
    };
  }, [detail, refresh]);

  useEffect(() => {
    // Nothing to catch up on before the first load or once the poll has closed.
    if (!detail || detail.poll.status === 'closed') return;
    let lastFetch = Date.now();
    const onReturn = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastFetch < RETURN_REFRESH_MIN_MS) return;
      lastFetch = Date.now();
      refresh().catch((err: unknown) => {
        console.error(err);
      });
    };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [detail, refresh]);
}
