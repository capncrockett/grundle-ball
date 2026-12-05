import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import App from './App';
import { renderWithRouter } from './test/testUtils';
import { server } from './test/server';
import { mockSleeperRostersAfter } from './test/fixtures/sleeper';
import { mockPollNow } from './test/fixtures/polls';

describe('App routing and navigation', () => {
  it('redirects "/" to "/standings" and highlights nav', async () => {
    renderWithRouter(<App />, { route: '/' });

    expect(await screen.findByRole('heading', { name: /^standings$/i })).toBeInTheDocument();
    const standingsLink = screen.getByRole('link', { name: /standings/i });
    expect(standingsLink).toHaveClass('btn-active');
  });

  it('keeps nav visible on unknown routes', () => {
    renderWithRouter(<App />, { route: '/not-a-route' });

    expect(screen.getByRole('banner')).toBeInTheDocument();
    const matchupsLink = screen.getByRole('link', { name: /matchups/i });
    expect(matchupsLink).not.toHaveClass('btn-active');
  });

  it('shows the Grundle Ball brand in the header', async () => {
    renderWithRouter(<App />, { route: '/' });

    expect(await screen.findByText(/^Grundle Ball$/)).toBeInTheDocument();
  });

  it('routes to constitution and highlights its nav item', async () => {
    renderWithRouter(<App />, { route: '/constitution' });

    expect(
      await screen.findByRole('heading', { name: /grundle league constitution/i }),
    ).toBeInTheDocument();

    const banner = screen.getByRole('banner');
    const constitutionLink = within(banner).getByRole('link', { name: /constitution/i });
    expect(constitutionLink).toHaveClass('btn-active');
    expect(constitutionLink).toHaveAttribute('href', '/constitution');
  });

  it('routes to the new Playoffs page and highlights its nav item', async () => {
    renderWithRouter(<App />, { route: '/playoffs' });

    expect(await screen.findByRole('heading', { name: /^playoffs$/i })).toBeInTheDocument();

    const banner = screen.getByRole('banner');
    const playoffsLink = within(banner).getByRole('link', { name: /^playoffs$/i });
    expect(playoffsLink).toHaveClass('btn-active');
  });

  it('redirects the legacy /playoffs/live route into the Grundle Bowl beta section', async () => {
    renderWithRouter(<App />, { route: '/playoffs/live' });

    expect(await screen.findByRole('heading', { name: /live playoffs/i })).toBeInTheDocument();
    expect(screen.getByText(/Beta/i)).toBeInTheDocument();

    const banner = screen.getByRole('banner');
    const betaLink = within(banner).getByRole('link', { name: /grundle bowl/i });
    expect(betaLink).toHaveClass('btn-active');
  });
  it('opens the Grundle Bowl beta on If Today until the regular season is final', async () => {
    // The default fixtures stand at 13 of 14 games.
    renderWithRouter(<App />, { route: '/beta/grundle-bowl' });

    expect(
      await screen.findByRole('heading', { name: /if the season ended today/i }),
    ).toBeInTheDocument();
    const tabs = within(screen.getByRole('navigation', { name: 'Grundle Bowl views' }));
    expect(tabs.getByRole('link', { name: 'If Today' })).toHaveAttribute('aria-current', 'page');
    expect(tabs.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Standings',
      'If Today',
      'Live',
    ]);
  });

  it('opens the Grundle Bowl beta on Live once the regular season is final', async () => {
    server.use(
      http.get('https://api.sleeper.app/v1/league/:leagueId/rosters', () =>
        HttpResponse.json(mockSleeperRostersAfter(14)),
      ),
    );
    renderWithRouter(<App />, { route: '/beta/grundle-bowl' });

    expect(await screen.findByRole('heading', { name: /live playoffs/i })).toBeInTheDocument();
    const tabs = within(screen.getByRole('navigation', { name: 'Grundle Bowl views' }));
    expect(tabs.getByRole('link', { name: 'Live' })).toHaveAttribute('aria-current', 'page');
  });

  it('routes to the Grundle Bowl standings', async () => {
    renderWithRouter(<App />, { route: '/beta/grundle-bowl/standings' });

    expect(
      await screen.findByRole('heading', { name: 'Grundle Bowl Standings' }),
    ).toBeInTheDocument();
    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('link', { name: /grundle bowl/i })).toHaveClass('btn-active');
  });

  it('routes to the polls from the header', async () => {
    server.use(http.get('*/api/polls', () => HttpResponse.json({ now: mockPollNow, polls: [] })));
    renderWithRouter(<App />, { route: '/polls' });

    expect(await screen.findByRole('heading', { name: 'Polls' })).toBeInTheDocument();
    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('link', { name: 'Polls' })).toHaveClass('btn-active');
  });
});
