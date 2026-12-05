// frontend/src/components/common/outlookSegments.ts
//
// The Outlook bar's segments for a league with a playoff field and optional
// first-round byes: a bye, a playoff spot without one, or the non-playoff
// side, which each league names (Toilet Bowl for the Grundle League,
// Consolation for the Sister League).

import type { OutlookSegment, OutlookTotal } from './SeasonOutlookBar';

// A colorblind-checked categorical set; the dark segment labels read on each.
const BYE_COLOR = '#338ced';
const PLAYOFFS_COLOR = '#e76624';
const OUT_COLOR = '#00a888';

type PlayoffFormat = {
  teamCount: number;
  playoffTeams: number;
  byeSeeds: number;
  /** What the league calls the teams that miss the playoffs. */
  outLabel: string;
};

/** Best to worst, covering every seed. Empty bands (no byes, everyone in) are left out. */
export function playoffOutlookSegments({
  teamCount,
  playoffTeams,
  byeSeeds,
  outLabel,
}: PlayoffFormat): OutlookSegment[] {
  const segments: OutlookSegment[] = [
    { key: 'bye', label: 'Bye', band: { first: 1, last: byeSeeds }, color: BYE_COLOR },
    {
      key: 'playoffs',
      label: 'Playoffs',
      band: { first: byeSeeds + 1, last: playoffTeams },
      color: PLAYOFFS_COLOR,
    },
    {
      key: 'out',
      label: outLabel,
      band: { first: playoffTeams + 1, last: teamCount },
      color: OUT_COLOR,
    },
  ];
  return segments.filter((segment) => segment.band.first <= segment.band.last);
}

/** Overall playoff odds, shown with the exact numbers. */
export const playoffOutlookTotal = (playoffTeams: number): OutlookTotal => ({
  label: `Top ${playoffTeams.toString()}`,
  band: { first: 1, last: playoffTeams },
});
