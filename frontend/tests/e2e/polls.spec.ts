import { expect, test, type Page } from '@playwright/test';
import { LEAGUE_ID } from '../../src/config/league';
import type { PollDetailResponse, PollsResponse, VoteRequest } from '../../src/polls/types';
import {
  mockClosedPollDetail,
  mockOpenPoll,
  mockOpenPollDetail,
  mockPollNow,
  mockPollsResponse,
} from '../../src/test/fixtures/polls';
import {
  mockSleeperLeague,
  mockSleeperRosters,
  mockSleeperUsers,
} from '../../src/test/fixtures/sleeper';

// SYNTHETIC polls (src/test/fixtures/polls.ts) served in place of the polls
// function, and the Sleeper fixture teams.
async function routePolls(page: Page) {
  const posted: VoteRequest[] = [];
  let open: PollDetailResponse = mockOpenPollDetail;
  await page.route(`**/league/${LEAGUE_ID}/users**`, (route) =>
    route.fulfill({ json: mockSleeperUsers }),
  );
  await page.route(`**/league/${LEAGUE_ID}/rosters**`, (route) =>
    route.fulfill({ json: mockSleeperRosters }),
  );
  await page.route(new RegExp(`/league/${LEAGUE_ID}(\\?.*)?$`), (route) =>
    route.fulfill({ json: mockSleeperLeague }),
  );
  // Anchored to the endpoint: a glob like **/api/polls** also catches Vite's /src/api/polls.ts.
  await page.route(/^https?:\/\/[^/]+\/api\/polls(\?.*)?$/, async (route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      const vote = request.postDataJSON() as VoteRequest;
      posted.push(vote);
      open = { ...open, voteCount: open.voteCount + 1 };
      return route.fulfill({ status: 201, json: { votedAt: mockPollNow } });
    }
    const id = new URL(request.url()).searchParams.get('id');
    if (id === null) return route.fulfill({ json: mockPollsResponse });
    if (id === mockOpenPoll.id) return route.fulfill({ json: open });
    if (id === mockClosedPollDetail.poll.id) return route.fulfill({ json: mockClosedPollDetail });
    return route.fulfill({ status: 404, json: { error: 'No poll by that name.' } });
  });
  return posted;
}

test.describe('Polls', () => {
  test('the polls function answers on this deployment', async ({ page }) => {
    // Not mocked: on a Vercel deployment this reaches the function and its Blob store.
    // page.request carries the page's cookies, including a protected deployment's bypass.
    const response = await page.request.get('/api/polls');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/json');
    const body = (await response.json()) as PollsResponse;
    expect(Array.isArray(body.polls)).toBe(true);
    expect(Number.isNaN(Date.parse(body.now))).toBe(false);

    // Votes are anonymous: a count, and never which teams voted or how.
    for (const poll of body.polls) {
      expect(typeof poll.voteCount).toBe('number');
      expect(poll).not.toHaveProperty('votedRosterIds');
      const detail = await page.request.get(`/api/polls?id=${poll.id}`);
      expect(detail.status()).toBe(200);
      const { voteCount, results, ...rest } = (await detail.json()) as PollDetailResponse;
      expect(typeof voteCount).toBe('number');
      expect(Object.keys(rest).sort()).toEqual(['now', 'poll']);
      if (results !== null) expect(JSON.stringify(results)).not.toMatch(/roster/i);
    }
  });

  test('a manager finds an open poll from the header and votes', async ({ page }) => {
    const posted = await routePolls(page);
    await page.goto('/standings');
    await page.getByRole('banner').getByRole('link', { name: 'Polls' }).click();
    await expect(page).toHaveURL(/\/polls$/);

    await page
      .getByRole('region', { name: 'Open' })
      .getByRole('link', { name: /Keeper Bowl re-vote/ })
      .click();
    await expect(page).toHaveURL(new RegExp(`/polls/${mockOpenPoll.id}$`));
    await expect(page.getByRole('heading', { name: 'Keeper Bowl re-vote' })).toBeVisible();

    await page.getByRole('combobox', { name: /your team/i }).selectOption('7');
    await page.getByRole('radio', { name: 'Yes', exact: true }).check();
    await page.getByRole('checkbox', { name: 'August 29' }).check();
    await page.getByRole('button', { name: 'Submit vote' }).click();

    await expect(page.getByText(/^Vote recorded for /)).toBeVisible();
    await expect(page.getByText('3 of 12 teams have voted.')).toBeVisible();
    expect(posted).toEqual([
      {
        pollId: mockOpenPoll.id,
        rosterId: 7,
        answers: { adopt: ['yes'], 'draft-weekend': ['aug-29'] },
      },
    ]);

    // The ballot fits phones without sideways scrolling.
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    // This browser remembers its own vote, and nobody else sees it.
    await page.reload();
    await expect(page.getByRole('status')).toContainText('You voted from this device as');
    await expect(page.getByRole('combobox', { name: /your team/i })).toHaveValue('7');
    await expect(page.getByRole('radio', { name: 'Yes', exact: true })).toBeChecked();
    await expect(page.getByRole('button', { name: 'Change vote' })).toBeVisible();
  });

  test('a closed poll shows the result in totals', async ({ page }) => {
    await routePolls(page);
    await page.goto(`/polls/${mockClosedPollDetail.poll.id}`);

    const results = page.getByRole('region', { name: 'Results' });
    await expect(results.getByText('Failed: 8-3 effective tally; 9 required')).toBeVisible();
    await expect(results.getByText(/counted as Yes/)).toBeVisible();
    await expect(results.getByText('August 22:', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /submit vote|change vote/i })).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });
});
