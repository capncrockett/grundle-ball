// frontend/src/components/common/outlookSegments.ts
//
// The Outlook bar's segments for a league with a playoff field and optional
// first-round byes: a bye, a playoff spot without one, or the non-playoff
// side, which each league names (Toilet Bowl for the Grundle League,
// Consolation for the Sister League). A league can also split off its last
// playoff seed when that seed has its own path in (the Grundle League's
// points-for seed).

import { formatSeedBand, type SeedBand } from '../../utils/seedBands';

export type OutlookSegment = {
  key: string;
  label: string;
  band: SeedBand;
  color: string;
  /** Explains the segment in the key and notes instead of its seed numbers. */
  detail?: string;
};

/** A figure shown with the exact numbers but not drawn, such as overall playoff odds. */
export type OutlookTotal = { label: string; band: SeedBand };

/** "seeds 3-5", "seed 6", or the segment's own detail. */
export const segmentDetail = (segment: OutlookSegment): string =>
  segment.detail ??
  `${segment.band.first === segment.band.last ? 'seed' : 'seeds'} ${formatSeedBand(segment.band)}`;

// A colorblind-checked categorical set; the dark segment labels read on each.
// Any two can sit side by side (a segment under 0.5% is not drawn), and the
// set passes the dataviz validator for every pair, not only neighbors. No
// fourth hue does, so a split-off band is a lighter step of its side's hue:
// the last playoff seed in light orange, and the upper non-playoff seeds (the
// Grundle Bowl Beta's Toilet Round 1) in light teal.
export const OUTLOOK_COLORS = {
  bye: '#338ced',
  playoffs: '#e76624',
  lastSeed: '#f5b48f',
  outTop: '#86dccf',
  out: '#00a888',
} as const;

type PlayoffFormat = {
  teamCount: number;
  playoffTeams: number;
  byeSeeds: number;
  /** What the league calls the teams that miss the playoffs. */
  outLabel: string;
  /** Show the last playoff seed as its own segment. */
  lastSeed?: { label: string; detail: string };
};

/** Best to worst, covering every seed. Empty bands (no byes, everyone in) are left out. */
export function playoffOutlookSegments({
  teamCount,
  playoffTeams,
  byeSeeds,
  outLabel,
  lastSeed,
}: PlayoffFormat): OutlookSegment[] {
  const lastPlayoffs = lastSeed ? playoffTeams - 1 : playoffTeams;
  const segments: OutlookSegment[] = [
    { key: 'bye', label: 'Bye', band: { first: 1, last: byeSeeds }, color: OUTLOOK_COLORS.bye },
    {
      key: 'playoffs',
      label: 'Playoffs',
      band: { first: byeSeeds + 1, last: lastPlayoffs },
      color: OUTLOOK_COLORS.playoffs,
    },
  ];
  if (lastSeed && playoffTeams > byeSeeds) {
    segments.push({
      key: 'last-seed',
      label: lastSeed.label,
      detail: lastSeed.detail,
      band: { first: playoffTeams, last: playoffTeams },
      color: OUTLOOK_COLORS.lastSeed,
    });
  }
  segments.push({
    key: 'out',
    label: outLabel,
    band: { first: playoffTeams + 1, last: teamCount },
    color: OUTLOOK_COLORS.out,
  });
  return segments.filter((segment) => segment.band.first <= segment.band.last);
}

/** Overall playoff odds, shown with the exact numbers. */
export const playoffOutlookTotal = (playoffTeams: number): OutlookTotal => ({
  label: `Top ${playoffTeams.toString()}`,
  band: { first: 1, last: playoffTeams },
});
