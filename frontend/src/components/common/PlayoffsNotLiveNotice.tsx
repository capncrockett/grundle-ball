import type { ReactNode } from 'react';

/**
 * Shown in place of a Live bracket until Sleeper has recorded the final
 * regular-season week. Before then Sleeper's bracket only reflects the
 * current standings, which If Today already previews. `ifToday` is the
 * page's own way to open its If Today view (a button or a link).
 */
export function PlayoffsNotLiveNotice({
  finalWeek,
  ifToday,
}: {
  finalWeek: number;
  ifToday: ReactNode;
}) {
  return (
    <div className="alert" role="status" data-testid="playoffs-not-live">
      <span>
        The playoffs go live once Week {finalWeek} is officially final on Sleeper. Until then,{' '}
        {ifToday} shows the bracket as if the season ended today.
      </span>
    </div>
  );
}
