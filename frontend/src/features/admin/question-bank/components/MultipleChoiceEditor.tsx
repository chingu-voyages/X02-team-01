"use client";

import { Plus, X } from "lucide-react";
import type { OptionState } from "@/features/admin/question-bank/utils/question-form-utils";

interface MultipleChoiceEditorProps {
  options: OptionState[];
  allowsMultipleAnswers: boolean;
  disabled: boolean;
  error?: string;
  onToggleMultiple: (checked: boolean) => void;
  onSetCorrectOption: (index: number, checked: boolean) => void;
  onUpdateOption: (index: number, text: string) => void;
  onAddOption: () => void;
  onRemoveOption: (index: number) => void;
}

export default function MultipleChoiceEditor({
  options,
  allowsMultipleAnswers,
  disabled,
  error,
  onToggleMultiple,
  onSetCorrectOption,
  onUpdateOption,
  onAddOption,
  onRemoveOption,
}: MultipleChoiceEditorProps) {
  return (
    <div className="mt-5 border-t border-brand-border pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-semibold text-brand-text/80 sm:text-sm">
          Answer options *
        </p>

        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-brand-text/75">
          <input
            type="checkbox"
            checked={allowsMultipleAnswers}
            disabled={disabled}
            onChange={(event) => onToggleMultiple(event.target.checked)}
            className="size-4 accent-brand-primary"
          />
          <span>Allow multiple correct answers</span>
        </label>
      </div>

      <div className="mt-3 space-y-2.5">
        {options.map((option, index) => (
          <div key={option.id} className="flex items-center gap-3">
            <input
              type={allowsMultipleAnswers ? "checkbox" : "radio"}
              name="correct-answer"
              checked={option.isCorrect}
              disabled={disabled}
              onChange={(event) =>
                onSetCorrectOption(index, event.target.checked)
              }
              aria-label={`Mark option ${index + 1} correct`}
              className="size-4 shrink-0 cursor-pointer accent-brand-primary"
            />

            <input
              value={option.text}
              disabled={disabled}
              onChange={(event) => onUpdateOption(index, event.target.value)}
              placeholder={`Option ${String.fromCharCode(65 + index)}`}
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2 text-base text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:bg-brand-surface/70 sm:text-sm"
            />

            {options.length > 2 && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onRemoveOption(index)}
                aria-label={`Remove option ${index + 1}`}
                className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-brand-text/65 transition-colors hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            )}
          </div>
        ))}
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={onAddOption}
        className="mt-4 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-brand-border bg-white px-4 py-2 text-xs font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface disabled:opacity-40 sm:text-sm"
      >
        <Plus aria-hidden="true" className="size-4 text-brand-primary" />
        <span>Add option</span>
      </button>

      {error && (
        <p className="mt-3 text-xs font-medium text-red-700">{error}</p>
      )}
    </div>
  );
}
