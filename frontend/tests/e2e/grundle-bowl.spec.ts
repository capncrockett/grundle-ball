import { expect, test, type Page } from '@playwright/test';
import type { SleeperRoster } from '../../src/api/sleeper';
import { LEAGUE_ID } from '../../src/config/league';
import {
  mockNFLState,
  mockSleeperLeague,
  mockSleeperRosters,
  mockSleeperRostersAfter,
  mockSleeperUsers,
} from '../../src/test/fixtures/sleeper';

// The fixture rosters stand at 13 of 14 games; mockSleeperRostersAfter(14) is a final season.
async function routeSleeper(page: Page, rosters: SleeperRoster[]) {
  await page.route(`**/league/${LEAGUE_ID}/users**`, (route) =>
    route.fulfill({ json: mockSleeperUsers }),
  );
  await page.route(`**/league/${LEAGUE_ID}/rosters**`, (route) => route.fulfill({ json: rosters }));
  // Anchored so it never also matches the /users, /rosters, or /matchups sub-paths.
  await page.route(new RegExp(`/league/${LEAGUE_ID}(\\?.*)?$`), (route) =>
    route.fulfill({ json: mockSleeperLeague }),
  );
  await page.route('**/state/nfl**', (route) => route.fulfill({ json: mockNFLState }));
  // Thirteen scored weeks plus the final week's pairings, so the odds load.
  await page.route(`**/league/${LEAGUE_ID}/matchups/**`, (route) => {
    const week = Number(new URL(route.request().url()).pathname.split('/').pop());
    const rows = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((rosterId) => ({
      roster_id: rosterId,
      matchup_id: Math.ceil(rosterId / 2),
      points: week === 14 ? 0 : 140 - rosterId * 4,
      starters: [],
      players: [],
    }));
    return route.fulfill({ json: rows });
  });
}

test.describe('Grundle Bowl Beta', () => {
  test('opens on If Today before the final week, and Live waits for it', async ({ page }) => {
    await routeSleeper(page, mockSleeperRosters);
    await page.goto('/beta/grundle-bowl');

    await expect(page).toHaveURL(/\/beta\/grundle-bowl\/if-today$/);
    await expect(page.getByRole('heading', { name: /if the season ended today/i })).toBeVisible();
    const tabs = page.getByRole('navigation', { name: 'Grundle Bowl views' });
    await tabs.getByRole('link', { name: 'Live', exact: true }).click();
    await expect(page.getByTestId('playoffs-not-live')).toContainText(
      'The playoffs go live once Week 14 is officially final on Sleeper.',
    );
    await expect(page.getByRole('heading', { name: 'Champ Bowl', exact: true })).toBeHidden();
  });

  test('opens on Live once the regular season is final', async ({ page }) => {
    await routeSleeper(page, mockSleeperRostersAfter(14));
    await page.goto('/beta/grundle-bowl');

    await expect(page).toHaveURL(/\/beta\/grundle-bowl\/live$/);
    await expect(page.getByRole('heading', { name: 'Champ Bowl', exact: true })).toBeVisible();
    await expect(page.getByTestId('playoffs-not-live')).toBeHidden();
  });

  test('standings show where each seed starts and an Outlook bar per team that fits', async ({
    page,
  }) => {
    await routeSleeper(page, mockSleeperRosters);
    await page.goto('/beta/grundle-bowl/standings');

    await expect(page.getByRole('heading', { name: 'Grundle Bowl Standings' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Outlook key' })).toBeVisible();
    const bars = page.getByRole('button', { name: /outlook:/ });
    await expect(bars).toHaveCount(mockSleeperRosters.length);
    await expect(page.getByRole('cell', { name: /^Champ Bowl bye$/ })).toHaveCount(2);
    await expect(page.getByRole('cell', { name: /^Toilet Bowl bye$/ })).toHaveCount(2);

    // The whole leader's bar fits on screen, phones included, and the page never scrolls sideways.
    const leaderBar = bars.first();
    const box = await leaderBar.boundingBox();
    const viewportWidth = await page.evaluate(() => window.innerWidth);
    expect(box && box.x >= 0 && box.x + box.width <= viewportWidth).toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    await leaderBar.click();
    await expect(leaderBar).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(/^Champ Bowl (100%|>99%|\d+%)$/)).toBeVisible();

    // The header copy pins just below the site header once the real one scrolls under it.
    const table = page.getByRole('table', { name: 'Grundle Bowl standings' });
    await table
      .getByRole('row')
      .nth(8)
      .evaluate((row) => {
        row.scrollIntoView({ block: 'start' });
      });
    const siteHeader = page.getByRole('banner');
    const stickyHeader = page.getByTestId('sticky-table-header');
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
  });
});
