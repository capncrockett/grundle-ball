import { fireEvent, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import PlayoffsLivePage from './PlayoffsLivePage';
import { renderWithRouter } from '../test/testUtils';
import { server } from '../test/server';
import { errorHandlers } from '../test/mocks/handlers';
import { mockSleeperRostersAfter } from '../test/fixtures/sleeper';

describe('PlayoffsLivePage', () => {
  it('renders the live bracket once the regular season is final and allows mode toggle', async () => {
    server.use(
      http.get('https://api.sleeper.app/v1/league/:leagueId/rosters', () =>
        HttpResponse.json(mockSleeperRostersAfter(14)),
      ),
    );
    renderWithRouter(<PlayoffsLivePage />);

    expect(await screen.findByRole('heading', { name: /live playoffs/i })).toBeInTheDocument();

    const [teamLabel] = await screen.findAllByText(/Big Ol' TDs/i);
    expect(teamLabel).toBeInTheDocument();
    expect(await screen.findByText('123.45')).toBeInTheDocument();
    expect(await screen.findByText('150.01')).toBeInTheDocument();
    expect(screen.queryByTestId('playoffs-not-live')).not.toBeInTheDocument();

    const rewardButton = screen.getByRole('button', { name: /reward mode/i });
    fireEvent.click(rewardButton);
    expect(rewardButton).toHaveClass('btn-primary');
  });

  it('waits for the final regular-season week and points to If Today', async () => {
    // The default fixtures stand at 13 of 14 games.
    renderWithRouter(<PlayoffsLivePage />);

    const notice = await screen.findByTestId('playoffs-not-live');
    expect(notice).toHaveTextContent(
      'The playoffs go live once Week 14 is officially final on Sleeper. Until then, If Today shows the bracket as if the season ended today.',
    );
    expect(screen.getByRole('link', { name: 'If Today' })).toHaveAttribute(
      'href',
      '/beta/grundle-bowl/if-today',
    );
    expect(screen.queryByRole('heading', { name: 'Champ Bowl' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /reward mode/i })).not.toBeInTheDocument();
  });

  it('waits for the final week without requesting playoff scores or the NFL week', async () => {
    // The default fixtures stand at 13 of 14 games; these requests would fail if made.
    const unused: string[] = [];
    server.use(
      http.get('https://api.sleeper.app/v1/league/:leagueId/matchups/:week', ({ request }) => {
        unused.push(request.url);
        return new HttpResponse(null, { status: 500 });
      }),
      http.get('https://api.sleeper.app/v1/state/nfl', ({ request }) => {
        unused.push(request.url);
        return new HttpResponse(null, { status: 500 });
      }),
    );
    renderWithRouter(<PlayoffsLivePage />);

    expect(await screen.findByTestId('playoffs-not-live')).toBeInTheDocument();
    expect(screen.queryByText(/Failed to load live playoffs/i)).not.toBeInTheDocument();
    expect(unused).toEqual([]);
  });

  it('shows an error, not the bracket, when playoff scores fail once live', async () => {
    server.use(
      http.get('https://api.sleeper.app/v1/league/:leagueId/rosters', () =>
        HttpResponse.json(mockSleeperRostersAfter(14)),
      ),
      http.get(
        'https://api.sleeper.app/v1/state/nfl',
        () => new HttpResponse(null, { status: 500 }),
      ),
    );
    renderWithRouter(<PlayoffsLivePage />);

    expect(await screen.findByText(/Failed to load live playoffs/i)).toBeInTheDocument();
    expect(screen.queryByTestId('playoffs-not-live')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /reward mode/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Champ Bowl' })).not.toBeInTheDocument();
  });

  it('shows error message when data fails to load', async () => {
    server.use(...errorHandlers);

    renderWithRouter(<PlayoffsLivePage />);

    expect(await screen.findByText(/Failed to load live playoffs/i)).toBeInTheDocument();
  });
});
