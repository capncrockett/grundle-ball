import { lazy, Suspense, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import {
  Link,
  Navigate,
  NavigationType,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from 'react-router-dom';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { GrundleBowlBetaLanding, GrundleBowlBetaLayout } from './components/GrundleBowlBetaLayout';
import { ThemeSelector } from './components/ThemeSelector';
import { ConstitutionPage } from './pages/ConstitutionPage';
import { MatchupsPage } from './pages/MatchupsPage';
import PlayoffsIfTodayPage from './pages/PlayoffsIfTodayPage';
import PlayoffsLivePage from './pages/PlayoffsLivePage';
import PlayoffsPage from './pages/PlayoffsPage';
import { StandingsPage } from './pages/StandingsPage';
import { isDraftIntelHost } from './draftIntelAccess';

const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const GrundleBowlStandingsPage = lazy(() => import('./pages/GrundleBowlStandingsPage'));
const PollsPage = lazy(() => import('./pages/PollsPage'));
const PollPage = lazy(() => import('./pages/PollPage'));
// Public but unlisted: no nav link. See frontend/src/config/league.ts SISTER_LEAGUE.
const SisterLeaguePage = lazy(() => import('./pages/SisterLeaguePage'));
const draftIntelBuildEnabled =
  typeof __DRAFT_INTEL_BUILD__ === 'undefined' || __DRAFT_INTEL_BUILD__;
const draftIntelEnabled =
  draftIntelBuildEnabled &&
  isDraftIntelHost(typeof window === 'undefined' ? undefined : window.location.hostname);
const DraftIntelPage = draftIntelEnabled ? lazy(() => import('./pages/DraftIntelPage')) : null;

/**
 * Publishes the sticky site header's height as --site-header-height, so
 * anything else pinned to the top of the page (table headers, a table of
 * contents) can sit just below it.
 */
function useSiteHeaderHeight(headerRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const root = document.documentElement;
    const publish = () => {
      root.style.setProperty('--site-header-height', `${header.offsetHeight.toString()}px`);
    };
    publish();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
    observer?.observe(header);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--site-header-height');
    };
  }, [headerRef]);
}

/**
 * Opens each new page at the top. The site header stays pinned, so its links
 * can be clicked from deep in a page, and the next page would otherwise open
 * at that depth. Back and forward keep the browser's own scroll restoration,
 * and a link to an anchor lands on the anchor.
 */
function useScrollToTopOnNavigate(): void {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  // Before paint, so the new page never shows at the old depth.
  useLayoutEffect(() => {
    if (navigationType === NavigationType.Pop || hash) return;
    window.scrollTo(0, 0);
  }, [pathname, hash, navigationType]);
}

type NavLinkProps = {
  to: string;
  label: string;
  icon: React.ReactNode;
};

function NavLink({ to, label, icon }: NavLinkProps) {
  const location = useLocation();
  const isActive = location.pathname === to || location.pathname.startsWith(`${to}/`);

  return (
    <Link
      to={to}
      aria-label={label}
      className={`btn btn-ghost btn-sm px-1 sm:px-3 ${isActive ? 'btn-active font-semibold' : 'opacity-80'}`}
    >
      <span className="flex items-center gap-1">
        {icon}
        <span className="hidden lg:inline">{label}</span>
      </span>
    </Link>
  );
}

type BuildInfo = typeof __BUILD_INFO__;

const fallbackBuildInfo: BuildInfo = {
  gitRef: null,
  vercelEnv: null,
};

const buildInfo: BuildInfo =
  typeof __BUILD_INFO__ === 'undefined' ? fallbackBuildInfo : __BUILD_INFO__;
const buildRef = buildInfo.gitRef ?? 'local';
const envLabel = buildInfo.vercelEnv ?? 'development';
const repoUrl = 'https://github.com/capncrockett/grundle-ball';

export default function App() {
  const headerRef = useRef<HTMLElement>(null);
  useSiteHeaderHeight(headerRef);
  useScrollToTopOnNavigate();

  return (
    <div className="min-h-screen flex flex-col bg-base-200 text-base-content">
      <header ref={headerRef} className="navbar sticky top-0 z-40 bg-base-100 shadow-md">
        <div className="navbar-start">
          <span className="btn btn-ghost normal-case text-sm sm:text-xl font-bold">
            <span className="sm:hidden">GB</span>
            <span className="hidden sm:inline">Grundle Ball</span>
          </span>
        </div>
        <div className="navbar-center">
          <nav className="flex gap-0.5 sm:gap-2">
            <NavLink
              to="/standings"
              label="Standings"
              icon={
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
                  />
                </svg>
              }
            />
            <NavLink
              to="/playoffs"
              label="Playoffs"
              icon={
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z"
                  />
                </svg>
              }
            />
            <NavLink
              to="/matchups"
              label="Matchups"
              icon={
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                  />
                </svg>
              }
            />
            <NavLink
              to="/history"
              label="History"
              icon={
                <span className="flex h-4 w-4 items-center justify-center rounded-sm border border-current text-[0.6rem] font-black">
                  H
                </span>
              }
            />
            {draftIntelEnabled && (
              <NavLink
                to="/local/draft-intel"
                label="Draft Intel"
                icon={
                  <span className="flex h-4 w-4 items-center justify-center rounded-sm bg-secondary/20 text-[0.5rem] font-black text-secondary">
                    DI
                  </span>
                }
              />
            )}
            <NavLink
              to="/constitution"
              label="Constitution"
              icon={
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
                  />
                </svg>
              }
            />
            <NavLink
              to="/polls"
              label="Polls"
              icon={
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
                  />
                </svg>
              }
            />
            <NavLink
              to="/beta/grundle-bowl"
              label="Grundle Bowl"
              icon={
                <span className="w-4 h-4 flex items-center justify-center text-[0.6rem] font-bold rounded-full bg-warning/20 text-warning">
                  β
                </span>
              }
            />
          </nav>
        </div>
        <div className="navbar-end">
          <ThemeSelector />
        </div>
      </header>

      <main className="flex-1">
        <Routes>
          <Route path="/" element={<Navigate to="/standings" replace />} />
          <Route path="/standings" element={<StandingsPage />} />
          <Route path="/playoffs" element={<PlayoffsPage />} />
          <Route path="/matchups" element={<MatchupsPage />} />
          <Route
            path="/history"
            element={
              <Suspense
                fallback={
                  <div className="flex justify-center py-16">
                    <span className="loading loading-spinner loading-lg" />
                  </div>
                }
              >
                <HistoryPage />
              </Suspense>
            }
          />
          {draftIntelEnabled && DraftIntelPage && (
            <Route
              path="/local/draft-intel"
              element={
                <Suspense
                  fallback={
                    <div className="flex justify-center py-16">
                      <span className="loading loading-spinner loading-lg" />
                    </div>
                  }
                >
                  <DraftIntelPage />
                </Suspense>
              }
            />
          )}
          <Route
            path="/sister-league"
            element={
              <Suspense
                fallback={
                  <div className="flex justify-center py-16">
                    <span className="loading loading-spinner loading-lg" />
                  </div>
                }
              >
                <SisterLeaguePage />
              </Suspense>
            }
          />
          <Route path="/constitution" element={<ConstitutionPage />} />
          <Route
            path="/polls"
            element={
              <Suspense
                fallback={
                  <div className="flex justify-center py-16">
                    <span className="loading loading-spinner loading-lg" />
                  </div>
                }
              >
                <PollsPage />
              </Suspense>
            }
          />
          <Route
            path="/polls/:pollId"
            element={
              <Suspense
                fallback={
                  <div className="flex justify-center py-16">
                    <span className="loading loading-spinner loading-lg" />
                  </div>
                }
              >
                <PollPage />
              </Suspense>
            }
          />
          <Route
            path="/beta/grundle-bowl"
            element={
              <GrundleBowlBetaLayout>
                <GrundleBowlBetaLanding />
              </GrundleBowlBetaLayout>
            }
          />
          <Route
            path="/beta/grundle-bowl/standings"
            element={
              <GrundleBowlBetaLayout>
                <Suspense
                  fallback={
                    <div className="flex justify-center py-16">
                      <span className="loading loading-spinner loading-lg" />
                    </div>
                  }
                >
                  <GrundleBowlStandingsPage />
                </Suspense>
              </GrundleBowlBetaLayout>
            }
          />
          <Route
            path="/beta/grundle-bowl/live"
            element={
              <GrundleBowlBetaLayout>
                <PlayoffsLivePage />
              </GrundleBowlBetaLayout>
            }
          />
          <Route
            path="/beta/grundle-bowl/if-today"
            element={
              <GrundleBowlBetaLayout>
                <PlayoffsIfTodayPage />
              </GrundleBowlBetaLayout>
            }
          />
          {/* Legacy links redirect to their new Beta home */}
          <Route
            path="/playoffs/live"
            element={<Navigate to="/beta/grundle-bowl/live" replace />}
          />
          <Route
            path="/playoffs/if-today"
            element={<Navigate to="/beta/grundle-bowl/if-today" replace />}
          />
        </Routes>
      </main>

      <footer className="mt-24 border-t border-base-300/50 bg-base-100/60 px-4 py-3 text-[0.7rem] text-base-content/55">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-5 gap-y-1">
          <span>
            <span className="font-semibold text-base-content/70">Branch:</span> {buildRef}
          </span>
          <span>
            <span className="font-semibold text-base-content/70">Environment:</span> {envLabel}
          </span>
          <a
            className="link-hover link text-base-content/65"
            href={repoUrl}
            target="_blank"
            rel="noreferrer"
          >
            Repository: {repoUrl}
          </a>
        </div>
      </footer>
      <SpeedInsights />
    </div>
  );
}
