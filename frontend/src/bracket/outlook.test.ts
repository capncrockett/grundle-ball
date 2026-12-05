import { GRUNDLE_BOWL_OUTLOOK_SEGMENTS, GRUNDLE_BOWL_OUTLOOK_TOTAL, startingSpot } from './outlook';
import { BRACKET_TEMPLATE } from './template';
import type { BracketRound } from './types';

const seedsIn = (rounds: BracketRound[]) =>
  BRACKET_TEMPLATE.filter((slot) => rounds.includes(slot.round))
    .flatMap((slot) => slot.positions.map((position) => position?.seed))
    .filter((seed): seed is number => seed != null)
    .sort((a, b) => a - b);

const seedsOf = (key: string) => {
  const segment = GRUNDLE_BOWL_OUTLOOK_SEGMENTS.find((s) => s.key === key);
  if (!segment) throw new Error(`No ${key} segment`);
  const seeds: number[] = [];
  for (let seed = segment.band.first; seed <= segment.band.last; seed += 1) seeds.push(seed);
  return seeds;
};

describe('Grundle Bowl outlook segments', () => {
  it('match where the bracket template starts each seed', () => {
    expect(seedsOf('champ-bye')).toEqual(seedsIn(['champ_round_2']));
    expect([...seedsOf('champ-round-1'), ...seedsOf('last-seed')]).toEqual(
      seedsIn(['champ_round_1']),
    );
    expect(seedsOf('toilet-round-1')).toEqual(seedsIn(['toilet_round_1']));
    expect(seedsOf('toilet-bye')).toEqual(seedsIn(['toilet_round_2']));
  });

  it('cover seeds 1-12 once each, best to worst, with the Champ Bowl as the total', () => {
    const covered = GRUNDLE_BOWL_OUTLOOK_SEGMENTS.flatMap((segment) => seedsOf(segment.key));
    expect(covered).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(GRUNDLE_BOWL_OUTLOOK_TOTAL).toEqual({
      label: 'Champ Bowl',
      band: { first: 1, last: 6 },
    });
  });
});

describe('startingSpot', () => {
  it("names each seed's first game and opponent, or its bye", () => {
    expect(startingSpot(1)).toEqual({ label: 'Champ Bowl bye', opponentSeed: null });
    expect(startingSpot(3)).toEqual({ label: 'Champ Round 1', opponentSeed: 6 });
    expect(startingSpot(5)).toEqual({ label: 'Champ Round 1', opponentSeed: 4 });
    expect(startingSpot(7)).toEqual({ label: 'Toilet Round 1', opponentSeed: 10 });
    expect(startingSpot(9)).toEqual({ label: 'Toilet Round 1', opponentSeed: 8 });
    expect(startingSpot(12)).toEqual({ label: 'Toilet Bowl bye', opponentSeed: null });
    expect(startingSpot(13)).toBeNull();
  });
});
