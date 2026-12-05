// frontend/src/polls/tally.ts
//
// Counting a poll's ballots under the constitution's voting rules (section 14):
// one vote per team, counted against every team in the league because there
// are no true abstentions, and "I'm with the majority" joining the winning
// explicit side when there is a clear winner.

import type { Ballot, ChoiceOption, ChoiceQuestion, PollThreshold, YesNoQuestion } from './types';

/** Yes votes needed to pass, out of every team in the league. */
export function requiredYes(threshold: PollThreshold, teamCount: number): number {
  if (threshold === 'unanimous') return teamCount;
  if (threshold === 'three-quarters') return Math.ceil(teamCount * 0.75);
  return Math.floor(teamCount / 2) + 1;
}

export const THRESHOLD_LABELS: Record<PollThreshold, string> = {
  majority: 'a majority',
  'three-quarters': '75%',
  unanimous: '100%',
};

export type YesNoTally = {
  yes: number[];
  no: number[];
  withMajority: number[];
  /** Where "I'm with the majority" votes went: the explicit leader, or nowhere on a tie. */
  delegatedTo: 'yes' | 'no' | null;
  effectiveYes: number;
  effectiveNo: number;
  required: number;
  passed: boolean;
  /** How the result reads, in the constitution's vote history style. */
  summary: string;
};

/** Roster ids for each answer. Ballots from teams outside the league are not counted. */
export function tallyYesNo(
  question: YesNoQuestion,
  ballots: Ballot[],
  leagueRosterIds: readonly number[],
): YesNoTally {
  const yes: number[] = [];
  const no: number[] = [];
  const withMajority: number[] = [];
  for (const ballot of ballots) {
    if (!leagueRosterIds.includes(ballot.rosterId)) continue;
    const [answer] = ballot.answers?.[question.id] ?? [];
    if (answer === 'yes') yes.push(ballot.rosterId);
    else if (answer === 'no') no.push(ballot.rosterId);
    else if (answer === 'with-majority') withMajority.push(ballot.rosterId);
  }
  const delegatedTo = yes.length > no.length ? 'yes' : no.length > yes.length ? 'no' : null;
  const effectiveYes = yes.length + (delegatedTo === 'yes' ? withMajority.length : 0);
  const effectiveNo = no.length + (delegatedTo === 'no' ? withMajority.length : 0);
  const required = requiredYes(question.threshold, leagueRosterIds.length);
  const passed = effectiveYes >= required;
  const tally = `${effectiveYes.toString()}-${effectiveNo.toString()}`;
  const summary = passed
    ? `Passed ${tally} (${required.toString()} needed)`
    : delegatedTo === null && withMajority.length > 0
      ? `Failed: ${yes.length.toString()}-${no.length.toString()} explicit tie; delegated votes could not resolve`
      : `Failed: ${tally} effective tally; ${required.toString()} required`;
  return {
    yes,
    no,
    withMajority,
    delegatedTo,
    effectiveYes,
    effectiveNo,
    required,
    passed,
    summary,
  };
}

export type ChoiceTally = {
  options: { option: ChoiceOption; rosterIds: number[] }[];
  /** The most-picked options; several on a tie, none before any votes. */
  leaders: ChoiceOption[];
};

export function tallyChoice(
  question: ChoiceQuestion,
  ballots: Ballot[],
  leagueRosterIds: readonly number[],
): ChoiceTally {
  const options = question.options.map((option) => ({
    option,
    rosterIds: ballots
      .filter(
        (ballot) =>
          leagueRosterIds.includes(ballot.rosterId) &&
          (ballot.answers?.[question.id] ?? []).includes(option.id),
      )
      .map((ballot) => ballot.rosterId),
  }));
  const most = Math.max(...options.map((entry) => entry.rosterIds.length));
  const leaders =
    most > 0 ? options.filter((entry) => entry.rosterIds.length === most).map((e) => e.option) : [];
  return { options, leaders };
}
