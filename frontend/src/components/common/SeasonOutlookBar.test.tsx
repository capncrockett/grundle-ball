import { fireEvent, render, screen, within } from '@testing-library/react';
import type { TeamOutlook } from '../../utils/seasonSimulation';
import type { OutlookSegment, OutlookTotal } from './outlookSegments';
import { OutlookKey, SeasonOutlookBar } from './SeasonOutlookBar';

// An 8-team league: two byes, six playoff teams, two in consolation.
const SEGMENTS: OutlookSegment[] = [
  { key: 'bye', label: 'Bye', band: { first: 1, last: 2 }, color: '#338ced' },
  { key: 'playoffs', label: 'Playoffs', band: { first: 3, last: 6 }, color: '#e76624' },
  { key: 'consolation', label: 'Consolation', band: { first: 7, last: 8 }, color: '#00a888' },
];
const TOTAL: OutlookTotal = { label: 'Top 6', band: { first: 1, last: 6 } };

// seedOdds[i] is the share of simulations finishing at seed i + 1.
const outlookWith = (seedOdds: number[]): TeamOutlook => ({
  teamId: 1,
  playoffOdds: seedOdds.slice(0, 6).reduce((sum, odds) => sum + odds, 0),
  byeOdds: seedOdds.slice(0, 2).reduce((sum, odds) => sum + odds, 0),
  seedOdds,
  mostLikelySeed: 1,
  projectedWins: 8,
});

// Each segment's flex-grow is its share, rounded here to dodge float noise.
const segmentsOf = (bar: HTMLElement) =>
  [...bar.querySelectorAll<HTMLElement>('[data-segment]')].map((segment) => ({
    key: segment.dataset.segment,
    share: Math.round(parseFloat(segment.style.flexGrow) * 100) / 100,
    text: segment.textContent,
  }));

describe('SeasonOutlookBar', () => {
  it('splits the bar best to worst, sized by share, labeling only wide segments', () => {
    // Bye 30%, Playoffs 55%, Consolation 15%.
    const outlook = outlookWith([0.2, 0.1, 0.2, 0.15, 0.1, 0.1, 0.1, 0.05]);
    render(
      <SeasonOutlookBar
        teamName="Alpha"
        outlook={outlook}
        bounds={{ best: 1, worst: 8 }}
        segments={SEGMENTS}
        total={TOTAL}
      />,
    );

    const bar = screen.getByRole('button', {
      name: 'Alpha outlook: Bye 30%, Playoffs 55%, Consolation 15%. Top 6 85%.',
    });
    expect(segmentsOf(bar)).toEqual([
      { key: 'bye', share: 0.3, text: '30%' },
      { key: 'playoffs', share: 0.55, text: '55%' },
      { key: 'consolation', share: 0.15, text: '' },
    ]);
  });

  it('shows settled outcomes as exactly 100% and 0% and draws no empty segments', () => {
    // Locked into seeds 3-6: Playoffs is clinched, Bye and Consolation are out.
    const outlook = outlookWith([0, 0, 0.4, 0.3, 0.2, 0.1, 0, 0]);
    render(
      <SeasonOutlookBar
        teamName="Beta"
        outlook={outlook}
        bounds={{ best: 3, worst: 6 }}
        segments={SEGMENTS}
        total={TOTAL}
      />,
    );

    const bar = screen.getByRole('button', {
      name: 'Beta outlook: Bye 0%, Playoffs 100%, Consolation 0%. Top 6 100%.',
    });
    expect(segmentsOf(bar)).toEqual([{ key: 'playoffs', share: 1, text: '100%' }]);
  });

  it('never rounds an open outcome to a certainty', () => {
    // Bye in nearly every run, but the schedule still allows seed 3.
    const outlook = outlookWith([0.9, 0.098, 0.002, 0, 0, 0, 0, 0]);
    render(
      <SeasonOutlookBar
        teamName="Delta"
        outlook={outlook}
        bounds={{ best: 1, worst: 3 }}
        segments={SEGMENTS}
        total={TOTAL}
      />,
    );

    expect(
      screen.getByRole('button', {
        name: 'Delta outlook: Bye >99%, Playoffs <1%, Consolation 0%. Top 6 100%.',
      }),
    ).toBeInTheDocument();
  });

  it('toggles the exact numbers on tap', () => {
    const outlook = outlookWith([0, 0, 0, 0, 0, 0, 0.6, 0.4]);
    render(
      <SeasonOutlookBar
        teamName="Gamma"
        outlook={outlook}
        bounds={{ best: 6, worst: 8 }}
        segments={SEGMENTS}
        total={TOTAL}
      />,
    );

    const bar = screen.getByRole('button', { name: /^Gamma outlook:/ });
    expect(screen.queryByText('Consolation >99%')).not.toBeInTheDocument();

    fireEvent.click(bar);
    expect(bar).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Consolation >99%')).toBeVisible();
    expect(screen.getByText('Top 6 <1%')).toBeVisible();

    fireEvent.click(bar);
    expect(screen.queryByText('Consolation >99%')).not.toBeInTheDocument();
  });
});

describe('OutlookKey', () => {
  it('names each segment with its seeds', () => {
    render(<OutlookKey segments={SEGMENTS} />);

    const items = within(screen.getByRole('list', { name: 'Outlook key' })).getAllByRole(
      'listitem',
    );
    expect(items.map((item) => item.textContent)).toEqual([
      'Outlook',
      'Bye seeds 1-2',
      'Playoffs seeds 3-6',
      'Consolation seeds 7-8',
    ]);
  });

  it('says "seed" for a one-seed band and prefers a segment detail when given', () => {
    render(
      <OutlookKey
        segments={[
          { key: 'bye', label: 'Bye', band: { first: 1, last: 1 }, color: '#338ced' },
          {
            key: 'last-seed',
            label: '6th Seed',
            detail: 'most PF of the rest',
            band: { first: 6, last: 6 },
            color: '#f5b48f',
          },
        ]}
      />,
    );

    const items = within(screen.getByRole('list', { name: 'Outlook key' })).getAllByRole(
      'listitem',
    );
    expect(items.map((item) => item.textContent)).toEqual([
      'Outlook',
      'Bye seed 1',
      '6th Seed most PF of the rest',
    ]);
  });
});
