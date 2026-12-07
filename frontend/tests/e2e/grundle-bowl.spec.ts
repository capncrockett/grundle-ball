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

  test('the mode toggle sits level with the Champ Bowl heading and stays in reach below it', async ({
    page,
  }) => {
    await routeSleeper(page, mockSleeperRosters);
    await page.goto('/beta/grundle-bowl/if-today');
    const champHeading = page.getByRole('heading', { name: 'Champ Bowl', exact: true });
    const reward = page.getByRole('button', { name: 'Reward mode' });
    await expect(champHeading).toBeVisible();

    // At rest, on the heading's line and to its right.
    const [headingBox, rewardBox] = await Promise.all([
      champHeading.boundingBox(),
      reward.boundingBox(),
    ]);
    if (!headingBox || !rewardBox) throw new Error('Heading or toggle not laid out');
    const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
    expect(Math.abs(middle(rewardBox) - middle(headingBox))).toBeLessThan(2);
    // The heading's box spans the row; its words end well before the toggle.
    const headingTextRight = await champHeading.evaluate((heading) => {
      const range = document.createRange();
      range.selectNodeContents(heading);
      return range.getBoundingClientRect().right;
    });
    expect(rewardBox.x).toBeGreaterThan(headingTextRight);

    // Down at the Toilet Bowl, it is pinned clear of the site header and still works.
    await page.getByRole('heading', { name: 'Toilet Bowl', exact: true }).scrollIntoViewIfNeeded();
    await expect(champHeading).not.toBeInViewport();
    await expect(reward).toBeInViewport();
    const siteHeader = await page.getByRole('banner').boundingBox();
    const pinned = await reward.boundingBox();
    if (!siteHeader || !pinned) throw new Error('Header or toggle not laid out');
    expect(pinned.y).toBeGreaterThanOrEqual(siteHeader.y + siteHeader.height);

    const scrolled = await page.evaluate(() => window.scrollY);
    await reward.click();
    await expect(reward).toHaveClass(/btn-primary/);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  });

  test('bracket avatars sit whole inside their tiles, and both sides of every tile fit', async ({
    page,
  }) => {
    await routeSleeper(page, mockSleeperRosters);
    await page.goto('/beta/grundle-bowl/if-today');
    await expect(page.locator('.card-compact .avatar').first()).toBeVisible();

    // Measured in the page, so a transform (such as a CSS scale) counts: an
    // avatar painted past an ancestor that clips its overflow loses that edge.
    const measure = () =>
      page.evaluate(() => {
        const found: string[] = [];
        for (const avatar of document.querySelectorAll('.card-compact .avatar')) {
          const box = avatar.getBoundingClientRect();
          const card = avatar.closest('.card-compact');
          if (box.width === 0 || !card) continue;
          const name = avatar.parentElement?.getAttribute('aria-label') ?? 'An avatar';
          for (let el = avatar.parentElement; el && card.contains(el); el = el.parentElement) {
            const { overflowX, overflowY } = getComputedStyle(el);
            if (overflowX === 'visible' && overflowY === 'visible') continue;
            const clip = el.getBoundingClientRect();
            const outside = {
              left: clip.left - box.left,
              top: clip.top - box.top,
              right: box.right - clip.right,
              bottom: box.bottom - clip.bottom,
            };
            const cut = Object.entries(outside).filter(([, px]) => px > 0.5);
            if (cut.length > 0) {
              found.push(
                `${name} is cut off on the ${cut.map(([side, px]) => `${side} by ${px.toFixed(1)}px`).join(', ')}`,
              );
              break;
            }
          }
        }
        // Both faces of each flip tile: the teams, and the reward side.
        for (const body of document.querySelectorAll<HTMLElement>('.card-compact .card-body')) {
          if (body.getBoundingClientRect().width === 0) continue;
          for (const el of [body, ...body.children]) {
            if (el.scrollHeight > el.clientHeight + 1) {
              found.push(
                `A tile's content overflows by ${String(el.scrollHeight - el.clientHeight)}px: ${body.textContent.slice(0, 60)}`,
              );
              break;
            }
          }
        }
        // On desktop the reward side's text sits centered in its tile. Measured
        // on the text itself, since its container can stretch to the edges;
        // a line's glyphs sit a little inside its line box, hence the slack.
        if (window.innerWidth >= 768) {
          for (const body of document.querySelectorAll<HTMLElement>(
            '.card-compact .card-body:has(> .flex-1:not(.divide-y))',
          )) {
            const box = body.getBoundingClientRect();
            if (box.width === 0) continue;
            let top = Infinity;
            let bottom = -Infinity;
            const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              if (!node.textContent?.trim()) continue;
              const range = document.createRange();
              range.selectNodeContents(node);
              const rect = range.getBoundingClientRect();
              if (rect.height === 0) continue;
              top = Math.min(top, rect.top);
              bottom = Math.max(bottom, rect.bottom);
            }
            const style = getComputedStyle(body);
            const above = top - (box.top + parseFloat(style.paddingTop));
            const below = box.bottom - parseFloat(style.paddingBottom) - bottom;
            if (Math.abs(above - below) > 6) {
              found.push(
                `A reward side is off center: ${above.toFixed(1)}px above, ${below.toFixed(1)}px below: ${body.textContent.slice(0, 40)}`,
              );
            }
          }
        }
        return found;
      });
    const problems = await measure();
    // The reward side's text steps up at md and lg; each step's narrowest
    // width is its tightest fit, so check those as well as this viewport's.
    const viewport = page.viewportSize();
    if (viewport && viewport.width >= 1024) {
      for (const width of [768, 1024]) {
        await page.setViewportSize({ width, height: viewport.height });
        // BracketGrid redraws on the next frame after a resize.
        await page.evaluate(
          () =>
            new Promise((resolve) => {
              requestAnimationFrame(() => requestAnimationFrame(resolve));
            }),
        );
        problems.push(...(await measure()).map((problem) => `At ${String(width)}px: ${problem}`));
      }
    }
    expect(problems).toEqual([]);
  });

  test('opens on Live once the regular season is final', async ({ page }) => {
    await routeSleeper(page, mockSleeperRostersAfter(14));
    await page.goto('/beta/grundle-bowl');

    await expect(page).toHaveURL(/\/beta\/grundle-bowl\/live$/);
    await expect(page.getByRole('heading', { name: 'Champ Bowl', exact: true })).toBeVisible();
    await expect(page.getByTestId('playoffs-not-live')).toBeHidden();
  });

  test('standings match Standings, with an Outlook bar per team that fits', async ({ page }) => {
    await routeSleeper(page, mockSleeperRosters);
    await page.goto('/beta/grundle-bowl/standings');

    await expect(page.getByRole('heading', { name: 'Grundle Bowl Standings' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Outlook key' })).toBeVisible();
    const bars = page.getByRole('button', { name: /outlook:/ });
    await expect(bars).toHaveCount(mockSleeperRosters.length);
    const table = page.getByRole('table', { name: 'Grundle Bowl standings' });
    await expect(table.getByRole('columnheader', { name: 'B/W' })).toHaveCount(1);
    await expect(table.getByRole('columnheader', { name: 'Starts In' })).toHaveCount(0);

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
