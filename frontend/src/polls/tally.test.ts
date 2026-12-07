import { requiredYes, tallyChoice, tallyYesNo } from './tally';
import type { ChoiceQuestion, YesNoQuestion } from './types';

// SYNTHETIC totals for a 12-team league.
const TEAMS = 12;

const rule: YesNoQuestion = {
  id: 'adopt',
  type: 'yes-no',
  prompt: 'Adopt it?',
  threshold: 'three-quarters',
  withMajority: true,
};

const votes = (yes: number, no: number, withMajority = 0) => ({
  yes,
  no,
  'with-majority': withMajority,
});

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
    const tally = tallyYesNo(rule, votes(10, 2), TEAMS);
    expect(tally.passed).toBe(true);
    expect(tally.summary).toBe('Passed 10-2 (9 needed)');
  });

  it('gives "with the majority" votes to the explicit leader', () => {
    const tally = tallyYesNo(rule, votes(6, 3, 3), TEAMS);
    expect(tally.delegatedTo).toBe('yes');
    expect([tally.effectiveYes, tally.effectiveNo]).toEqual([9, 3]);
    expect(tally.passed).toBe(true);

    // Reads like the Keeper Bowl vote in the constitution: 8-4 effective, 9 required.
    const short = tallyYesNo(rule, votes(5, 4, 3), TEAMS);
    expect([short.effectiveYes, short.effectiveNo]).toEqual([8, 4]);
    expect(short.summary).toBe('Failed: 8-4 effective tally; 9 required');
  });

  it('leaves delegated votes out on an explicit tie, so the proposal fails', () => {
    const tally = tallyYesNo(rule, votes(5, 5, 2), TEAMS);
    expect(tally.delegatedTo).toBeNull();
    expect(tally.passed).toBe(false);
    expect(tally.summary).toBe('Failed: 5-5 explicit tie; delegated votes could not resolve');
  });

  it('counts a missing vote against passage', () => {
    const unanimous = { ...rule, threshold: 'unanimous' as const };
    expect(tallyYesNo(unanimous, votes(11, 0), TEAMS).summary).toBe(
      'Failed: 11-0 effective tally; 12 required',
    );
    expect(tallyYesNo(rule, {}, TEAMS).summary).toBe('Failed: 0-0 effective tally; 9 required');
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

  it('totals each option and finds the leaders, ties included', () => {
    const tally = tallyChoice(day, { 'aug-22': 2, 'aug-29': 0, 'sep-5': 2 });
    expect(tally.options.map((entry) => [entry.option.id, entry.votes])).toEqual([
      ['aug-22', 2],
      ['aug-29', 0],
      ['sep-5', 2],
    ]);
    expect(tally.leaders.map((option) => option.id)).toEqual(['aug-22', 'sep-5']);
  });

  it('has no leader before any votes', () => {
    expect(tallyChoice(day, {}).leaders).toEqual([]);
  });

  it('reads option ids that share a name with built-in object properties', () => {
    const builtIns: ChoiceQuestion = {
      ...day,
      options: [
        { id: 'constructor', label: 'Constructor' },
        { id: 'to-string', label: 'toString' },
      ],
    };
    // An empty total for "constructor" is 0, not the inherited Object function.
    expect(tallyChoice(builtIns, {}).options.map((entry) => entry.votes)).toEqual([0, 0]);
    expect(tallyChoice(builtIns, { constructor: 3 }).leaders.map((o) => o.id)).toEqual([
      'constructor',
    ]);
  });
});
