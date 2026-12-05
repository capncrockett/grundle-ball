import { expect, test, type Page } from '@playwright/test';
import { LEAGUE_ID } from '../../src/config/league';
import {
  mockNFLState,
  mockSleeperLeague,
  mockSleeperRosters,
  mockSleeperUsers,
} from '../../src/test/fixtures/sleeper';

// The site header stays pinned to the top of every page (App.tsx), so its
// links can be clicked from anywhere, and it covers whatever scrolls under it.

const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

// The bottom of everything pinned to the top: the site header, plus the
// Standings header copy while it shows.
const pinnedBottom = (page: Page) =>
  page.evaluate(() => {
    const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
    const copy = document.querySelector('[data-testid="sticky-table-header"]');
    const copyBottom =
      copy && getComputedStyle(copy).visibility !== 'hidden'
        ? copy.getBoundingClientRect().bottom
        : 0;
    return Math.max(header, copyBottom);
  });

// The fixture rosters stand at 13 of 14 games, so every page shows Outlook bars.
async function routeSleeper(page: Page) {
  await page.route(`**/league/${LEAGUE_ID}/users**`, (route) =>
    route.fulfill({ json: mockSleeperUsers }),
  );
  await page.route(`**/league/${LEAGUE_ID}/rosters**`, (route) =>
    route.fulfill({ json: mockSleeperRosters }),
  );
  // Anchored so it never also matches the /users, /rosters, or /matchups sub-paths.
  await page.route(new RegExp(`/league/${LEAGUE_ID}(\\?.*)?$`), (route) =>
    route.fulfill({ json: mockSleeperLeague }),
  );
  await page.route('**/state/nfl**', (route) => route.fulfill({ json: mockNFLState }));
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

test('a header link clicked deep in a page opens the next page at the top', async ({ page }) => {
  // The Sister League and the Constitution need no live API.
  await page.route(/https:\/\/[^/]*(?:sleeper\.app|espn\.com)\//, (route) => route.abort());
  await page.goto('/sister-league');
  await expect(page.getByRole('table', { name: 'Standings' })).toBeVisible();
  await page.evaluate(() => {
    window.scrollTo(0, 1400);
  });
  await expect.poll(() => scrollY(page)).toBe(1400);

  await page.getByRole('banner').getByRole('link', { name: 'Constitution' }).click();
  await expect(page).toHaveURL(/\/constitution$/);
  await expect.poll(() => scrollY(page)).toBe(0);
  await expect(
    page.getByRole('heading', { name: /grundle league constitution/i }),
  ).toBeInViewport();

  // Back is left to the browser, which returns toward where the reader was
  // (capped while the Constitution is still on screen) rather than the top.
  await page.goBack();
  await expect(page).toHaveURL(/\/sister-league$/);
  await expect.poll(() => scrollY(page)).toBeGreaterThan(0);
});

test('constitution contents land each section just below the header', async ({ page }) => {
  await page.goto('/constitution');
  await page
    .getByRole('navigation', { name: /constitution table of contents/i })
    .getByRole('link', { name: /^keepers$/i })
    .click();
  await expect(page).toHaveURL(/#keepers$/);

  // Clear of the header, with the heading's 1rem margin (scroll-mt-4) and no more.
  await expect
    .poll(async () => {
      const [header, heading] = await Promise.all([
        page.getByRole('banner').boundingBox(),
        page.locator('#keepers').boundingBox(),
      ]);
      return header && heading ? Math.round(heading.y - (header.y + header.height)) : null;
    })
    .toBe(16);
});

const pages = ['/standings', '/beta/grundle-bowl/standings'];
const covers = ['site header', 'table header copy'] as const;

for (const path of pages) {
  for (const cover of covers) {
    test(`Shift+Tab brings a bar under the ${cover} into the clear on ${path}`, async ({
      page,
      browserName,
    }) => {
      // Safari moves Tab focus between links and form fields only, by default.
      test.skip(browserName === 'webkit', 'Tab does not reach buttons in Safari by default');
      await routeSleeper(page);
      await page.goto(path);
      const bars = page.getByRole('button', { name: /outlook:/ });
      await expect(bars).toHaveCount(mockSleeperRosters.length);
      const [first, second] = [bars.nth(0), bars.nth(1)];

      // Tuck the first bar under the site header, which pins the table header copy below it.
      await first.evaluate((bar) => {
        window.scrollBy(0, bar.getBoundingClientRect().top - 28);
      });
      const copy = page.getByTestId('sticky-table-header');
      await expect(copy).toBeVisible();
      if (cover === 'table header copy') {
        // Or move it down into the copy's band, clear of the site header.
        const [siteBox, copyBox] = await Promise.all([
          page.getByRole('banner').boundingBox(),
          copy.boundingBox(),
        ]);
        if (!siteBox || !copyBox) throw new Error('Pinned headers not laid out');
        const siteBottom = siteBox.y + siteBox.height;
        const band = copyBox.y + copyBox.height - siteBottom;
        await first.evaluate(
          (bar, top) => {
            window.scrollBy(0, bar.getBoundingClientRect().top - top);
          },
          siteBottom + (band - 16) / 2,
        );
        await expect(copy).toBeVisible();
      }
      // Focus the second bar where it is, without scrolling.
      await second.evaluate((bar) => {
        bar.focus({ preventScroll: true });
      });
      const firstBox = await first.boundingBox();
      expect(firstBox && firstBox.y < (await pinnedBottom(page))).toBe(true);

      await page.keyboard.press('Shift+Tab');
      await expect(first).toBeFocused();
      await expect
        .poll(async () => {
          const box = await first.boundingBox();
          return box ? box.y >= (await pinnedBottom(page)) - 0.5 : false;
        })
        .toBe(true);
    });
  }
}
