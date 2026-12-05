// frontend/src/components/polls/PollQuestionField.tsx
//
// One question on the ballot. Yes-no questions state what they need to pass;
// choice questions allow up to maxChoices picks.

import { useId } from 'react';
import type { PollQuestion } from '../../polls/types';
import { THRESHOLD_LABELS, requiredYes } from '../../polls/tally';

type Option = { id: string; label: string; hint?: string };

const yesNoOptions = (withMajority: boolean | undefined): Option[] => [
  { id: 'yes', label: 'Yes' },
  { id: 'no', label: 'No' },
  ...(withMajority
    ? [
        {
          id: 'with-majority',
          label: "I'm with the majority",
          hint: 'Joins whichever side has more Yes or No votes. On a tie it counts for neither.',
        },
      ]
    : []),
];

type PollQuestionFieldProps = {
  question: PollQuestion;
  value: string[];
  onChange: (next: string[]) => void;
  teamCount: number;
};

export function PollQuestionField({
  question,
  value,
  onChange,
  teamCount,
}: PollQuestionFieldProps) {
  const options: Option[] =
    question.type === 'yes-no' ? yesNoOptions(question.withMajority) : question.options;
  const limit = question.type === 'yes-no' ? 1 : (question.maxChoices ?? 1);
  const multiple = limit > 1;
  const idPrefix = useId();

  const toggle = (id: string) => {
    if (!multiple) {
      onChange([id]);
      return;
    }
    onChange(value.includes(id) ? value.filter((chosen) => chosen !== id) : [...value, id]);
  };

  return (
    <fieldset className="fieldset gap-2">
      <legend className="fieldset-legend text-base">{question.prompt}</legend>
      {question.detail && <p className="text-sm text-base-content/70">{question.detail}</p>}
      {question.type === 'yes-no' && teamCount > 0 && (
        <p className="text-xs text-base-content/60">
          Passes with {requiredYes(question.threshold, teamCount)} of {teamCount} teams (
          {THRESHOLD_LABELS[question.threshold]}).
        </p>
      )}
      {multiple && (
        <p className="text-xs text-base-content/60">
          Pick up to {limit === options.length ? 'all' : limit}.
        </p>
      )}
      <div className="flex flex-col gap-2">
        {options.map((option) => {
          const checked = value.includes(option.id);
          const inputId = `${idPrefix}-${option.id}`;
          const hintId = `${inputId}-hint`;
          // The hint describes the option rather than naming it, so the name stays short.
          return (
            <div key={option.id} className="flex items-start gap-2">
              <input
                id={inputId}
                type={multiple ? 'checkbox' : 'radio'}
                className={multiple ? 'checkbox checkbox-sm mt-0.5' : 'radio radio-sm mt-0.5'}
                name={question.id}
                value={option.id}
                checked={checked}
                disabled={multiple && !checked && value.length >= limit}
                aria-describedby={option.hint ? hintId : undefined}
                onChange={() => {
                  toggle(option.id);
                }}
              />
              <div>
                <label htmlFor={inputId} className="text-sm cursor-pointer">
                  {option.label}
                </label>
                {option.hint && (
                  <p id={hintId} className="text-xs text-base-content/60">
                    {option.hint}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
