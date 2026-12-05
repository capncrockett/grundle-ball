// frontend/src/components/GrundleBowlBetaLayout.tsx
//
// Wraps the Grundle Bowl Beta: the Champ / Keeper / Toilet Bowl bracket from
// the Keeper Bowl proposal, which the league voted down for 2026 (see the
// constitution's "Rule & Vote History"). It lives here, clearly labeled Beta,
// so the league can see how a season would play out under it; the official
// bracket is the Playoffs page.

import { useEffect, useState, type FC, type ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { getLeague, getLeagueRosters, getLeagueUsers } from '../api/sleeper';
import { mergeRostersAndUsersToTeams } from '../utils/sleeperTransforms';
import { regularSeasonFinal, regularSeasonWeeksFor } from '../utils/grundleSeedRanges';
import { LEAGUE_ID } from '../config/league';

const BETA_ROOT = '/beta/grundle-bowl';

const TABS = [
  { to: `${BETA_ROOT}/standings`, label: 'Standings' },
  { to: `${BETA_ROOT}/if-today`, label: 'If Today' },
  { to: `${BETA_ROOT}/live`, label: 'Live' },
];

export const GrundleBowlBetaLayout: FC<{ children: ReactNode }> = ({ children }) => {
  const location = useLocation();

  return (
    <div>
      <div className="bg-warning/10 border-b border-warning/30">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-base-content/80">
            <span className="badge badge-warning badge-sm shrink-0">Beta</span>
            <span>
              Grundle Bowl is the bracket from the Keeper Bowl proposal, which fell one vote short
              in 2026 (8-4, with 9 needed; see{' '}
              <Link to="/constitution" className="link">
                Rule &amp; Vote History
              </Link>
              ). See how this season would play out under it. The official bracket lives on the{' '}
              <Link to="/playoffs" className="link">
                Playoffs
              </Link>{' '}
              page.
            </span>
          </div>
          <nav className="flex gap-1 shrink-0" aria-label="Grundle Bowl views">
            {TABS.map((tab) => (
              <Link
                key={tab.to}
                to={tab.to}
                aria-current={location.pathname === tab.to ? 'page' : undefined}
                className={`btn btn-xs ${location.pathname === tab.to ? 'btn-active' : 'btn-ghost'}`}
              >
                {tab.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
      {children}
    </div>
  );
};

/**
 * The section's landing: If Today until Sleeper has recorded the final
 * regular-season week, then Live, as on the Playoffs page.
 */
export const GrundleBowlBetaLanding: FC = () => {
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getLeague(LEAGUE_ID), getLeagueRosters(LEAGUE_ID), getLeagueUsers(LEAGUE_ID)])
      .then(([league, rosters, users]) =>
        regularSeasonFinal(
          mergeRostersAndUsersToTeams(rosters, users, league),
          regularSeasonWeeksFor(league),
        )
          ? 'live'
          : 'if-today',
      )
      .catch(() => 'if-today')
      .then((view) => {
        if (!cancelled) setTarget(`${BETA_ROOT}/${view}`);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return target ? (
    <Navigate to={target} replace />
  ) : (
    <div className="flex justify-center py-16">
      <span className="loading loading-spinner loading-lg" />
    </div>
  );
};

export default GrundleBowlBetaLayout;
