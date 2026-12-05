import { requiredYes, tallyChoice, tallyYesNo } from './tally';
import type { Ballot, ChoiceQuestion, YesNoQuestion } from './types';

// SYNTHETIC ballots for a 12-team league.
const league = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

const rule: YesNoQuestion = {
  id: 'adopt',
  type: 'yes-no',
  prompt: 'Adopt it?',
  threshold: 'three-quarters',
  withMajority: true,
};

const ballots = (answers: Record<number, string[]>): Ballot[] =>
  Object.entries(answers).map(([rosterId, picked]) => ({
    rosterId: Number(rosterId),
    votedAt: '2026-12-08T12:00:00.000Z',
    changes: 0,
    answers: { adopt: picked, day: picked },
  }));

const votes = (yes: number, no: number, withMajority = 0): Ballot[] =>
  ballots(
    Object.fromEntries(
      league
        .slice(0, yes + no + withMajority)
        .map((id, index) => [
          id,
          [index < yes ? 'yes' : index < yes + no ? 'no' : 'with-majority'],
        ]),
    ),
  );

describe('requiredYes', () => {
  it('counts every team in the league, as the constitution does', () => {
    expect(requiredYes('three-quarters', 12)).toBe(9);
    expect(requiredYes('unanimous', 12)).toBe(12);
    expect(requiredYes('majority', 12)).toBe(7);
    expect(requiredYes('majority', 11)).toBe(6);
    expect(requiredYes('three-quarters', 10)).toBe(8);
  });
});

describe('tallyYesNo', () => {
  it('passes with enough yes votes and reads like the vote history', () => {
    const tally = tallyYesNo(rule, votes(10, 2), league);
    expect(tally.passed).toBe(true);
    expect(tally.summary).toBe('Passed 10-2 (9 needed)');
  });

  it('gives "with the majority" votes to the explicit leader', () => {
    const tally = tallyYesNo(rule, votes(6, 3, 3), league);
    expect(tally.delegatedTo).toBe('yes');
    expect([tally.effectiveYes, tally.effectiveNo]).toEqual([9, 3]);
    expect(tally.passed).toBe(true);

    // Reads like the Keeper Bowl vote in the constitution: 8-4 effective, 9 required.
    const short = tallyYesNo(rule, votes(5, 4, 3), league);
    expect([short.effectiveYes, short.effectiveNo]).toEqual([8, 4]);
    expect(short.summary).toBe('Failed: 8-4 effective tally; 9 required');
  });

  it('leaves delegated votes out on an explicit tie, so the proposal fails', () => {
    const tally = tallyYesNo(rule, votes(5, 5, 2), league);
    expect(tally.delegatedTo).toBeNull();
    expect(tally.passed).toBe(false);
    expect(tally.summary).toBe('Failed: 5-5 explicit tie; delegated votes could not resolve');
  });

  it('counts a missing vote against passage and ignores teams outside the league', () => {
    const unanimous = { ...rule, threshold: 'unanimous' as const };
    expect(tallyYesNo(unanimous, votes(11, 0), league).summary).toBe(
      'Failed: 11-0 effective tally; 12 required',
    );
    const outsider: Ballot = {
      rosterId: 99,
      votedAt: '2026-12-08T12:00:00.000Z',
      changes: 0,
      answers: { adopt: ['yes'] },
    };
    expect(tallyYesNo(rule, [...votes(8, 0), outsider], league).effectiveYes).toBe(8);
  });
});

describe('tallyChoice', () => {
  const day: ChoiceQuestion = {
    id: 'day',
    type: 'choice',
    prompt: 'Which weekends work?',
    options: [
      { id: 'aug-22', label: 'August 22' },
      { id: 'aug-29', label: 'August 29' },
      { id: 'sep-5', label: 'September 5' },
    ],
    maxChoices: 2,
  };

  it('lists who picked each option and the leaders, ties included', () => {
    const tally = tallyChoice(
      day,
      ballots({ 1: ['aug-22', 'sep-5'], 2: ['sep-5'], 3: ['aug-22'], 99: ['aug-29'] }),
      league,
    );
    expect(tally.options.map((entry) => [entry.option.id, entry.rosterIds])).toEqual([
      ['aug-22', [1, 3]],
      ['aug-29', []],
      ['sep-5', [1, 2]],
    ]);
    expect(tally.leaders.map((option) => option.id)).toEqual(['aug-22', 'sep-5']);
  });

  it('has no leader before any votes', () => {
    expect(tallyChoice(day, [], league).leaders).toEqual([]);
  });
});
