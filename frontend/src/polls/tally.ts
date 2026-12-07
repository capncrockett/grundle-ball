// frontend/src/polls/tally.ts
//
// Counting a poll's ballots under the constitution's voting rules (section 14):
// one vote per team, counted against every team in the league because there
// are no true abstentions, and "I'm with the majority" joining the winning
// explicit side when there is a clear winner.

import { own } from './own';
import type { ChoiceOption, ChoiceQuestion, PollThreshold, YesNoQuestion } from './types';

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
  yes: number;
  no: number;
  withMajority: number;
  /** Where "I'm with the majority" votes went: the explicit leader, or nowhere on a tie. */
  delegatedTo: 'yes' | 'no' | null;
  effectiveYes: number;
  effectiveNo: number;
  required: number;
  passed: boolean;
  /** How the result reads, in the constitution's vote history style. */
  summary: string;
};

/** A question's totals from the polls function: teams per answer id; a missing answer has none. */
export type AnswerCounts = Readonly<Partial<Record<string, number>>>;

export function tallyYesNo(
  question: YesNoQuestion,
  counts: AnswerCounts,
  teamCount: number,
): YesNoTally {
  const yes = own(counts, 'yes') ?? 0;
  const no = own(counts, 'no') ?? 0;
  const withMajority = own(counts, 'with-majority') ?? 0;
  const delegatedTo = yes > no ? 'yes' : no > yes ? 'no' : null;
  const effectiveYes = yes + (delegatedTo === 'yes' ? withMajority : 0);
  const effectiveNo = no + (delegatedTo === 'no' ? withMajority : 0);
  const required = requiredYes(question.threshold, teamCount);
  const passed = effectiveYes >= required;
  const tally = `${effectiveYes.toString()}-${effectiveNo.toString()}`;
  const summary = passed
    ? `Passed ${tally} (${required.toString()} needed)`
    : delegatedTo === null && withMajority > 0
      ? `Failed: ${yes.toString()}-${no.toString()} explicit tie; delegated votes could not resolve`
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
  options: { option: ChoiceOption; votes: number }[];
  /** The most-picked options; several on a tie, none before any votes. */
  leaders: ChoiceOption[];
};

export function tallyChoice(question: ChoiceQuestion, counts: AnswerCounts): ChoiceTally {
  const options = question.options.map((option) => ({
    option,
    votes: own(counts, option.id) ?? 0,
  }));
  const most = Math.max(...options.map((entry) => entry.votes));
  const leaders =
    most > 0 ? options.filter((entry) => entry.votes === most).map((entry) => entry.option) : [];
  return { options, leaders };
}
