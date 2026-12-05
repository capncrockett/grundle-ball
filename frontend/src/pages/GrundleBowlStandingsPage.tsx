// frontend/src/pages/GrundleBowlStandingsPage.tsx
//
// The Grundle Bowl Beta's standings: the Standings page itself, with what each
// seed plays for under the Keeper Bowl proposal and Outlook bars split by
// where each seed would start. Seeding is the league's own, so only those
// change. See bracket/outlook.ts.

import { StandingsPage, type StandingsView } from './StandingsPage';
import { STANDINGS_GLOSSARY } from './narratives.tsx';
import { GRUNDLE_BOWL_OUTLOOK_SEGMENTS, GRUNDLE_BOWL_OUTLOOK_TOTAL } from '../bracket/outlook';

const SEED_PATHS = [
  { seeds: 'Seeds 1-2', path: 'Bye into Champ Bowl Round 2.' },
  {
    seeds: 'Seeds 3-6',
    path: 'Champ Round 1. Winners advance; losers drop into the Keeper Bowl instead of going home.',
  },
  {
    seeds: 'Seeds 7-10',
    path: 'Toilet Round 1. Winners climb into the Keeper Bowl; losers stay in the Toilet Bowl.',
  },
  { seeds: 'Seeds 11-12', path: 'Bye in the Toilet Bowl.' },
];

const GRUNDLE_BOWL_VIEW: StandingsView = {
  title: 'Grundle Bowl Standings',
  intro:
    "The current seeds under the Keeper Bowl proposal. Seeding follows the league's rules; what changes is what each seed plays for.",
  lead: (
    <section className="card bg-base-100 border border-base-300" aria-labelledby="seed-paths">
      <div className="card-body p-4 gap-2">
        <h2 id="seed-paths" className="card-title text-base">
          What each seed plays for
        </h2>
        <ul className="text-sm leading-snug space-y-1">
          {SEED_PATHS.map((entry) => (
            <li key={entry.seeds}>
              <span className="font-semibold">{entry.seeds}:</span> {entry.path}
            </li>
          ))}
        </ul>
        <p className="text-sm">
          The Keeper Bowl champion finishes 5th and earns one extra keeper next season.
        </p>
      </div>
    </section>
  ),
  outlook: { segments: GRUNDLE_BOWL_OUTLOOK_SEGMENTS, total: GRUNDLE_BOWL_OUTLOOK_TOTAL },
  tableLabel: 'Grundle Bowl standings',
  // Every seed plays on in the proposal, so x marks a Champ Bowl spot, not the playoffs.
  glossary: STANDINGS_GLOSSARY.map((entry) =>
    entry.code === 'x' ? { ...entry, description: 'Clinched a Champ Bowl spot' } : entry,
  ),
};

export default function GrundleBowlStandingsPage() {
  return <StandingsPage view={GRUNDLE_BOWL_VIEW} />;
}
