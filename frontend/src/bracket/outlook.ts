// frontend/src/bracket/outlook.ts
//
// The Grundle Bowl Beta's view of the standings. Seeding is the league's own
// (constitution section 11); the proposal changes only what each seed plays
// for. Seeds 1-2 skip Champ Round 1. Seeds 3-6 play it, and its losers drop
// into the Keeper Bowl. Seeds 7-10 play Toilet Round 1, and its winners climb
// into the Keeper Bowl. Seeds 11-12 skip Toilet Round 1.

import {
  OUTLOOK_COLORS,
  type OutlookSegment,
  type OutlookTotal,
} from '../components/common/outlookSegments';
import { BRACKET_TEMPLATE } from './template';
import type { BracketRound, BracketSlot } from './types';

/**
 * The Outlook bar's segments, by starting spot. Seed 6, the points-for seed,
 * keeps its own segment as on Standings.
 */
export const GRUNDLE_BOWL_OUTLOOK_SEGMENTS: OutlookSegment[] = [
  { key: 'champ-bye', label: 'Champ Bye', band: { first: 1, last: 2 }, color: OUTLOOK_COLORS.bye },
  {
    key: 'champ-round-1',
    label: 'Champ Round 1',
    band: { first: 3, last: 5 },
    color: OUTLOOK_COLORS.playoffs,
  },
  {
    key: 'last-seed',
    label: '6th Seed',
    detail: 'most PF of the rest',
    band: { first: 6, last: 6 },
    color: OUTLOOK_COLORS.lastSeed,
  },
  {
    key: 'toilet-round-1',
    label: 'Toilet Round 1',
    band: { first: 7, last: 10 },
    color: OUTLOOK_COLORS.outTop,
  },
  {
    key: 'toilet-bye',
    label: 'Toilet Bye',
    band: { first: 11, last: 12 },
    color: OUTLOOK_COLORS.out,
  },
];

/** Overall Champ Bowl odds, shown with the exact numbers. */
export const GRUNDLE_BOWL_OUTLOOK_TOTAL: OutlookTotal = {
  label: 'Champ Bowl',
  band: { first: 1, last: 6 },
};

/** Where a seed starts: its first game and opponent's seed, or a bye (no opponent). */
export type StartingSpot = { label: string; opponentSeed: number | null };

// The rounds where seeds enter the bracket. A seed placed in a Round 2 slot has a bye.
const STARTING_ROUNDS: Partial<Record<BracketRound, string>> = {
  champ_round_1: 'Champ Round 1',
  champ_round_2: 'Champ Bowl bye',
  toilet_round_1: 'Toilet Round 1',
  toilet_round_2: 'Toilet Bowl bye',
};

/** Read from the bracket template, so it cannot drift from the Beta bracket itself. */
export function startingSpot(
  seed: number,
  template: readonly BracketSlot[] = BRACKET_TEMPLATE,
): StartingSpot | null {
  for (const slot of template) {
    const label = STARTING_ROUNDS[slot.round];
    const index = slot.positions.findIndex((position) => position?.seed === seed);
    if (!label || index === -1) continue;
    return { label, opponentSeed: slot.positions[index === 0 ? 1 : 0]?.seed ?? null };
  }
  return null;
}
