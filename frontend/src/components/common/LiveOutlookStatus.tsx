import type { GrundleLiveWeek } from '../../utils/grundleLiveWeek';

export function LiveOutlookStatus({ week, updatedAt }: GrundleLiveWeek) {
  const time = new Date(updatedAt);
  return (
    <p className="text-xs text-base-content/70">
      Live estimate · Week {week} · Updated{' '}
      <time dateTime={time.toISOString()}>
        {time.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
      </time>
    </p>
  );
}
