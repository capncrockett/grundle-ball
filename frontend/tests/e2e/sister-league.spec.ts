import { expect, test } from '@playwright/test';
import snapshot from '../../src/data/sisterLeagueSnapshot.json' with { type: 'json' };

test('Sister League standings, races, and scoring work without live APIs', async ({
  page,
}, testInfo) => {
  const apiRequests: string[] = [];
  await page.route(/https:\/\/[^/]*(?:sleeper\.app|espn\.com)\//, (route) => {
    apiRequests.push(new URL(route.request().url()).hostname);
    return route.abort();
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/sister-league');
  await expect(page.getByRole('heading', { name: snapshot.leagueName, exact: true })).toBeVisible();
  const standings = page.getByRole('table', { name: 'Standings' });
  await expect(standings.getByRole('row')).toHaveCount(snapshot.teams.length + 1);
  const seasonOver = snapshot.teams.every(
    (team) => team.wins + team.losses + team.ties >= snapshot.regularSeasonWeeks,
  );
  if (seasonOver) {
    // The Outlook column leaves with the regular season; the page integration
    // tests cover it with a fixture.
    await expect(standings.getByRole('columnheader', { name: 'Outlook' })).toHaveCount(0);
    testInfo.annotations.push({
      type: 'skipped-check',
      description: 'Outlook: the checked-in snapshot is past the regular season',
    });
  } else {
    await expect(page.getByRole('list', { name: 'Outlook key' })).toBeVisible();
    await expect(standings.getByRole('columnheader', { name: 'Outlook' })).toBeVisible();
    const bars = standings.getByRole('button', { name: /outlook:/ });
    await expect(bars).toHaveCount(snapshot.teams.length);
    // The whole leader's bar fits on screen, phones included, without scrolling the table.
    const leaderBar = bars.first();
    const box = await leaderBar.boundingBox();
    const viewportWidth = await page.evaluate(() => window.innerWidth);
    expect(box && box.x >= 0 && box.x + box.width <= viewportWidth).toBe(true);
    await leaderBar.click();
    await expect(leaderBar).toHaveAttribute('aria-expanded', 'true');
    await expect(
      standings.getByText(`Top ${snapshot.playoffTeamCount.toString()} `, { exact: false }),
    ).toBeVisible();
  }
  await expect(
    page.getByRole('navigation').getByRole('link', { name: /sister league/i }),
  ).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: testInfo.outputPath('sister-standings.png') });

  for (const name of ['Bubble Watch', 'Bye Chase']) {
    const panel = page.getByRole('region', { name, exact: true });
    // Race cards exist only while a race is open, so a refreshed snapshot can
    // legitimately have none (always the case once the season ends). The
    // SisterLeaguePage integration tests cover the cards with a fixture.
    if ((await panel.count()) === 0) {
      testInfo.annotations.push({
        type: 'skipped-check',
        description: `${name}: no open race in the checked-in snapshot`,
      });
      continue;
    }
    const card = panel.locator('details').first();
    const summary = card.locator('summary');
    await expect(summary).toBeVisible();
    await summary.focus();
    await summary.press('Enter');
    await expect(card).toHaveAttribute('open', '');
    await expect(card.getByText(/Most likely finish:/)).toBeVisible();
    await expect(card.getByLabel(/Odds by remaining record/)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: testInfo.outputPath(`sister-${name === 'Bubble Watch' ? 'bubble' : 'bye'}.png`),
    });
    await summary.press('Enter');
    await expect(card).not.toHaveAttribute('open', '');
  }

  const scoring = page.getByRole('region', { name: 'Season scoring' });
  await scoring.scrollIntoViewIfNeeded();
  await expect(scoring.getByRole('row')).toHaveCount(snapshot.teams.length + 1);
  await page.screenshot({ path: testInfo.outputPath('sister-scoring.png') });
  expect(apiRequests).toEqual([]);
  expect(errors).toEqual([]);
});
