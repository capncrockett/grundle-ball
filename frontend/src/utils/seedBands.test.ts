import type { TeamOutlook } from './seasonSimulation';
import { formatSeedBand, seedBandOdds, seedBandSettled } from './seedBands';

const outlookWith = (seedOdds: number[]): TeamOutlook => ({
  teamId: 1,
  playoffOdds: 0,
  byeOdds: 0,
  seedOdds,
  mostLikelySeed: 1,
  projectedWins: 0,
});

describe('seedBandOdds', () => {
  it('sums the share of finishes at each seed in the band', () => {
    const outlook = outlookWith([0.1, 0.2, 0.3, 0.25, 0.15]);

    expect(seedBandOdds(outlook, { first: 1, last: 2 })).toBeCloseTo(0.3);
    expect(seedBandOdds(outlook, { first: 3, last: 4 })).toBeCloseTo(0.55);
    expect(seedBandOdds(outlook, { first: 5, last: 5 })).toBeCloseTo(0.15);
  });
});

describe('seedBandSettled', () => {
  const band = { first: 3, last: 6 };

  it('clinches a band that holds every reachable seed', () => {
    expect(seedBandSettled({ best: 3, worst: 6 }, band)).toEqual({
      clinched: true,
      eliminated: false,
    });
  });

  it('eliminates a band that holds no reachable seed, from either side', () => {
    expect(seedBandSettled({ best: 1, worst: 2 }, band)).toEqual({
      clinched: false,
      eliminated: true,
    });
    expect(seedBandSettled({ best: 7, worst: 9 }, band)).toEqual({
      clinched: false,
      eliminated: true,
    });
  });

  it('leaves a band open while the range straddles an edge', () => {
    expect(seedBandSettled({ best: 2, worst: 3 }, band)).toEqual({
      clinched: false,
      eliminated: false,
    });
    expect(seedBandSettled({ best: 6, worst: 7 }, band)).toEqual({
      clinched: false,
      eliminated: false,
    });
  });
});

describe('formatSeedBand', () => {
  it('writes a range, or one seed alone', () => {
    expect(formatSeedBand({ first: 3, last: 6 })).toBe('3-6');
    expect(formatSeedBand({ first: 1, last: 1 })).toBe('1');
  });
});
