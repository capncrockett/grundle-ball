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
