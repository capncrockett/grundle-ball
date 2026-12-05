// frontend/src/components/common/SeasonOutlookBar.tsx
//
// One stacked bar per team showing where its simulated regular-season
// finishes land, split into the seed bands a league defines (for example
// Bye, Playoffs, Consolation). Tapping a bar shows the exact numbers.

import { Fragment, useState } from 'react';
import { formatOdds, type TeamOutlook } from '../../utils/seasonSimulation';
import {
  formatSeedBand,
  seedBandOdds,
  seedBandSettled,
  type SeedBand,
} from '../../utils/seedBands';
import type { SeedBounds } from '../../utils/seedRanges';

export type OutlookSegment = {
  key: string;
  label: string;
  band: SeedBand;
  color: string;
};

/** A figure shown with the exact numbers but not drawn, such as overall playoff odds. */
export type OutlookTotal = { label: string; band: SeedBand };

const SEGMENT_TEXT_COLOR = '#14171c';
/** Segments narrower than this share are drawn without a number inside. */
const LABEL_MIN_SHARE = 0.2;
/** Shares that round to 0% get no sliver in the bar. */
const DRAW_MIN_SHARE = 0.005;

export function OutlookSwatch({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
      style={{ backgroundColor: color }}
    />
  );
}

export function OutlookKey({ segments }: { segments: readonly OutlookSegment[] }) {
  return (
    <ul
      className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-2 text-xs text-base-content/70"
      aria-label="Outlook key"
    >
      <li className="font-semibold">Outlook</li>
      {segments.map((segment) => (
        <li key={segment.key} className="inline-flex items-center gap-1.5">
          <OutlookSwatch color={segment.color} />
          {segment.label}{' '}
          <span className="text-base-content/50">seeds {formatSeedBand(segment.band)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Inline prose: "Bye (seeds 1-2), Playoffs (seeds 3-6), or Toilet Bowl (seeds 7-12)". */
export function OutlookSegmentList({ segments }: { segments: readonly OutlookSegment[] }) {
  return (
    <>
      {segments.map((segment, index) => (
        <Fragment key={segment.key}>
          {index > 0 &&
            (index < segments.length - 1 ? ', ' : segments.length > 2 ? ', or ' : ' or ')}
          <span className="font-semibold">{segment.label}</span> (seeds{' '}
          {formatSeedBand(segment.band)})
        </Fragment>
      ))}
    </>
  );
}

type SeasonOutlookBarProps = {
  teamName: string;
  outlook: TeamOutlook;
  /** Best and worst reachable seeds, so settled outcomes show exactly 100% or 0%. */
  bounds: SeedBounds;
  /** Best to worst; together they should cover every seed. */
  segments: readonly OutlookSegment[];
  total: OutlookTotal;
};

export function SeasonOutlookBar({
  teamName,
  outlook,
  bounds,
  segments,
  total,
}: SeasonOutlookBarProps) {
  const [showNumbers, setShowNumbers] = useState(false);
  const shares = segments.map((segment) => {
    const share = seedBandOdds(outlook, segment.band);
    return { ...segment, share, text: formatOdds(share, seedBandSettled(bounds, segment.band)) };
  });
  const totalText = formatOdds(
    seedBandOdds(outlook, total.band),
    seedBandSettled(bounds, total.band),
  );
  const summary = shares.map((segment) => `${segment.label} ${segment.text}`).join(', ');

  return (
    <div className="flex min-w-[7rem] flex-col gap-1 sm:min-w-[9rem]">
      <button
        type="button"
        className="flex h-4 w-full cursor-pointer gap-0.5 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-base-content"
        aria-label={`${teamName} outlook: ${summary}. ${total.label} ${totalText}.`}
        aria-expanded={showNumbers}
        onClick={() => {
          setShowNumbers((shown) => !shown);
        }}
      >
        {shares
          .filter((segment) => segment.share >= DRAW_MIN_SHARE)
          .map((segment) => (
            <span
              key={segment.key}
              data-segment={segment.key}
              className="flex h-full min-w-0 items-center justify-center overflow-hidden text-[0.625rem] font-semibold leading-none tabular-nums first:rounded-l last:rounded-r"
              style={{
                flex: `${segment.share.toString()} 1 0`,
                backgroundColor: segment.color,
                color: SEGMENT_TEXT_COLOR,
              }}
              title={`${segment.label} (seeds ${formatSeedBand(segment.band)}): ${segment.text}`}
            >
              {segment.share >= LABEL_MIN_SHARE ? segment.text : null}
            </span>
          ))}
      </button>
      {showNumbers && (
        <p className="flex flex-wrap gap-x-2 gap-y-0.5 text-[0.7rem] leading-snug text-base-content/80">
          {shares.map((segment) => (
            <span key={segment.key} className="inline-flex items-center gap-1 whitespace-nowrap">
              <OutlookSwatch color={segment.color} />
              {segment.label} {segment.text}
            </span>
          ))}
          <span className="whitespace-nowrap font-semibold">
            {total.label} {totalText}
          </span>
        </p>
      )}
    </div>
  );
}
