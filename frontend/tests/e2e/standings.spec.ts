import { expect, test } from '@playwright/test';
import type { SleeperLeague, SleeperRoster } from '../../src/api/sleeper';
import { LEAGUE_ID } from '../../src/config/league';
import {
  mockSleeperLeague,
  mockSleeperRosters,
  mockSleeperUsers,
} from '../../src/test/fixtures/sleeper';

const preseasonLeague: SleeperLeague = {
  ...mockSleeperLeague,
  league_id: LEAGUE_ID,
  season: '2026',
  season_type: 'pre',
  status: 'pre_draft',
  settings: { playoff_week_start: 15, divisions: 3 },
  metadata: {
    division_1: 'D1',
    division_2: 'D2',
    division_3: 'D3',
  },
};

const preseasonRosters: SleeperRoster[] = mockSleeperRosters.map((roster, index) => ({
  ...roster,
  league_id: LEAGUE_ID,
  division_id: undefined,
  settings: {
    ...roster.settings,
    division: (index % 3) + 1,
    wins: 0,
    losses: 0,
    ties: 0,
    fpts: 0,
    fpts_decimal: 0,
    fpts_against: 0,
    fpts_against_decimal: 0,
  },
}));

test.describe('Standings page during the regular season', () => {
  test('shows an Outlook bar per team that fits on screen and opens its numbers', async ({
    page,
  }, testInfo) => {
    await page.route(`**/league/${LEAGUE_ID}/users**`, (route) =>
      route.fulfill({ json: mockSleeperUsers }),
    );
    await page.route(`**/league/${LEAGUE_ID}/rosters**`, (route) =>
      route.fulfill({ json: mockSleeperRosters }),
    );
    // Anchored so it never also matches the /users, /rosters, or /matchups sub-paths.
    await page.route(new RegExp(`/league/${LEAGUE_ID}(\\?.*)?$`), (route) =>
      route.fulfill({
        json: { ...mockSleeperLeague, league_id: LEAGUE_ID, scoring_settings: { pass_yd: 0.04 } },
      }),
    );
    // Thirteen scored weeks and one current starter per roster in Week 14.
    await page.route(`**/league/${LEAGUE_ID}/matchups/**`, (route) => {
      const week = Number(new URL(route.request().url()).pathname.split('/').pop());
      const rows = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((rosterId) => ({
        roster_id: rosterId,
        matchup_id: Math.ceil(rosterId / 2),
        points: week === 14 ? 50 + rosterId : 140 - rosterId * 4,
        starters: [String(rosterId)],
        players: [String(rosterId)],
        starters_points: [50 + rosterId],
      }));
      return route.fulfill({ json: rows });
    });
    await page.route('**/football/nfl/scoreboard?**', (route) =>
      route.fulfill({
        json: {
          season: { year: 2025 },
          week: { number: 14 },
          events: [
            {
              competitions: [
                {
                  competitors: [{ team: { abbreviation: 'KC' } }, { team: { abbreviation: 'LV' } }],
                  status: {
                    period: 2,
                    clock: 0,
                    type: { name: 'STATUS_IN_PROGRESS', state: 'in', completed: false },
                  },
                },
              ],
            },
          ],
        },
      }),
    );
    await page.route('**/projections/nfl/2025/14?**', (route) =>
      route.fulfill({
        json: mockSleeperRosters.map(({ roster_id }) => ({
          player_id: String(roster_id),
          team: 'KC',
          stats: { pass_yd: 2000 },
        })),
      }),
    );
    await page.goto('/standings');

    await expect(page.getByText(/Live estimate · Week 14/)).toBeVisible();
    await expect(page.getByRole('list', { name: 'Outlook key' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Outlook', exact: true })).toBeVisible();
    const bars = page.getByRole('button', { name: /outlook:/ });
    await expect(bars).toHaveCount(mockSleeperRosters.length);

    // The whole leader's bar fits on screen, phones included, without scrolling the table.
    const leaderBar = bars.first();
    const box = await leaderBar.boundingBox();
    const viewportWidth = await page.evaluate(() => window.innerWidth);
    expect(box && box.x >= 0 && box.x + box.width <= viewportWidth).toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    await leaderBar.click();
    await expect(leaderBar).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(/^Top 6 /)).toBeVisible();

    // The table scrolls sideways only; every row shows without a nested vertical scroll.
    const standings = page
      .getByRole('table')
      .filter({ has: page.getByRole('columnheader', { name: 'Outlook', exact: true }) });
    const scrollsVertically = await standings.evaluate((table) => {
      const wrapper = table.parentElement;
      return wrapper ? wrapper.scrollHeight > wrapper.clientHeight : true;
    });
    expect(scrollsVertically).toBe(false);

    // The site header stays at the top of the window. The table's header copy stays
    // out of sight until the real header slides under it, then pins just below it,
    // column for column, even after a sideways scroll.
    const siteHeader = page.getByRole('banner');
    const stickyHeader = page.getByTestId('sticky-table-header');
    await expect(stickyHeader).toBeHidden();
    await standings
      .getByRole('row')
      .nth(8)
      .evaluate((row) => {
        row.scrollIntoView({ block: 'start' });
      });
    await expect.poll(async () => (await siteHeader.boundingBox())?.y).toBe(0);
    await expect(siteHeader.getByRole('link', { name: /standings/i })).toBeVisible();
    await expect(stickyHeader).toBeVisible();
    await expect
      .poll(async () => {
        const [site, copy] = await Promise.all([
          siteHeader.boundingBox(),
          stickyHeader.boundingBox(),
        ]);
        return site && copy ? Math.abs(copy.y - (site.y + site.height)) < 1 : false;
      })
      .toBe(true);

    const realRecord = standings.getByRole('columnheader', { name: 'Record', exact: true });
    const copyRecord = stickyHeader.locator('th', { hasText: /^Record$/ });
    const columnsAligned = async () => {
      const [real, copy] = await Promise.all([realRecord.boundingBox(), copyRecord.boundingBox()]);
      return real && copy
        ? Math.abs(real.x - copy.x) < 1 && Math.abs(real.width - copy.width) < 1
        : false;
    };
    await expect.poll(columnsAligned).toBe(true);
    const scrolledBy = await standings.evaluate((table) => {
      const wrapper = table.parentElement;
      if (!wrapper) return 0;
      wrapper.scrollLeft = 160;
      return wrapper.scrollLeft;
    });
    // The phone's table is wider than the screen, so the sideways scroll really happens there.
    if (testInfo.project.name === 'iphone-12') expect(scrolledBy).toBeGreaterThan(0);
    await expect.poll(columnsAligned).toBe(true);
  });
});

test.describe('Standings page with preseason divisions', () => {
  test('shows division lineups without inventing seeds or performance stats', async ({ page }) => {
    await page.route(`**/league/${LEAGUE_ID}**`, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(preseasonLeague),
      }),
    );
    await page.route(`**/league/${LEAGUE_ID}/users**`, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockSleeperUsers),
      }),
    );
    await page.route(`**/league/${LEAGUE_ID}/rosters**`, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(preseasonRosters),
      }),
    );
    await page.goto('/standings');

    const preseason = page.getByTestId('division-preseason');
    await expect(
      preseason.getByRole('heading', { name: /2026 preseason divisions/i }),
    ).toBeVisible();
    await expect(preseason.getByRole('heading', { name: 'D1' })).toBeVisible();
    await expect(preseason.getByRole('heading', { name: 'D2' })).toBeVisible();
    await expect(preseason.getByRole('heading', { name: 'D3' })).toBeVisible();
    await expect(preseason.locator('.card')).toHaveCount(3);
    await expect(preseason.getByText("Big Ol' TDs")).toBeVisible();

    await expect(page.getByRole('columnheader', { name: /^Seed$/i })).toHaveCount(0);
    await expect(page.getByText(/Toughest Schedule/i)).toHaveCount(0);
    await expect(page.getByText(/Standings Glossary/i)).toHaveCount(0);
  });
});
