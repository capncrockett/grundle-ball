// frontend/src/utils/seedBands.ts
//
// Seed bands: runs of final regular-season seeds that end a season the same
// way (a bye, a playoff spot without a bye, the consolation side), and the
// share of a team's simulated finishes that land in one.

import type { TeamOutlook } from './seasonSimulation';
import type { SeedBounds } from './seedRanges';

/** A run of final regular-season seeds, inclusive. */
export type SeedBand = { first: number; last: number };

/** Share of simulated finishes that land inside `band`. */
export const seedBandOdds = (outlook: TeamOutlook, band: SeedBand): number =>
  outlook.seedOdds.slice(band.first - 1, band.last).reduce((sum, odds) => sum + odds, 0);

/**
 * Whether a team's best/worst seed range already settles `band`: clinched
 * when every possible seed is inside it, eliminated when none is.
 */
export const seedBandSettled = (
  bounds: SeedBounds,
  band: SeedBand,
): { clinched: boolean; eliminated: boolean } => ({
  clinched: bounds.best >= band.first && bounds.worst <= band.last,
  eliminated: bounds.worst < band.first || bounds.best > band.last,
});

/** "3-6", or "1" for a one-seed band. */
export const formatSeedBand = ({ first, last }: SeedBand): string =>
  first === last ? first.toString() : `${first.toString()}-${last.toString()}`;
