"use client";

import { useId } from "react";
import { Check, X } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroupItem } from "@/components/ui/radio-group";

interface OptionItemProps {
  questionType: "single" | "multiple";
  option: string;
  id: string;
  position?: number;
  isSelected: boolean;
  onSelect: () => void;
  isSubmitted: boolean;
  feedbackReleased: boolean;
  correctOptionIds: string[];
  disabled?: boolean;
}

export default function OptionItem({
  questionType,
  option,
  id,
  position,
  isSelected,
  onSelect,
  isSubmitted,
  feedbackReleased,
  correctOptionIds,
  disabled = false,
}: OptionItemProps) {
  // Name the actual control from its visible answer text, not the badge
  // or verdict. React supplies a unique, server/client-stable label ID.
  const labelId = useId();

  const isMultiple = questionType === "multiple";

  // Never infer correctness when the backend withheld its feedback.
  const hasFeedback = isSubmitted && feedbackReleased;
  const isCorrectOption = hasFeedback && correctOptionIds.includes(id);
  const isIncorrectSelection = hasFeedback && isSelected && !isCorrectOption;
  const isMissedCorrectOption =
    isMultiple && hasFeedback && !isSelected && isCorrectOption;
  const isSelectedCorrectOption =
    isMultiple && hasFeedback && isSelected && isCorrectOption;

  const isLocked = isSubmitted || disabled;
  const isMutedLocked =
    isLocked &&
    !isSelected &&
    !isCorrectOption &&
    !isIncorrectSelection &&
    !isMissedCorrectOption;

  const choiceLabel =
    position && position >= 1 && position <= 26
      ? String.fromCharCode(64 + position)
      : null;

  const appearance = isMissedCorrectOption
    ? "border-2 border-amber-600 bg-amber-50/80 text-amber-950"
    : isCorrectOption
      ? isMultiple
        ? "border-2 border-emerald-700 bg-emerald-50/75 text-emerald-950"
        : "border-2 border-emerald-700 bg-emerald-50/75 text-brand-text"
      : isIncorrectSelection
        ? "border-2 border-red-700 bg-red-50/75 text-brand-text"
        : isSelected
          ? "border-2 border-brand-primary bg-brand-surface text-brand-text"
          : isMutedLocked
            ? "border border-brand-border/80 bg-white text-brand-text/45"
            : "border border-brand-border bg-white text-brand-text";

  const letterBadgeAppearance = isMissedCorrectOption
    ? "bg-amber-200/80 text-amber-900"
    : isCorrectOption
      ? "bg-emerald-800 text-white"
      : isIncorrectSelection
        ? "bg-red-700 text-white"
        : isSelected
          ? "bg-brand-primary text-white"
          : isMutedLocked
            ? "bg-brand-surface/70 text-brand-primary/40"
            : "bg-brand-surface text-brand-primary";

  // Single-answer questions swap the radio input for circular verdict icons;
  // multi-answer questions preserve the original checkbox states after submission.
  const showSingleVerdictIcon =
    !isMultiple && (isCorrectOption || isIncorrectSelection);

  const checkboxStateStyle = isSelectedCorrectOption
    ? "border-emerald-700 data-[state=checked]:border-emerald-700 data-[state=checked]:bg-emerald-700 data-[state=checked]:text-white"
    : isMissedCorrectOption
      ? "border-amber-700 bg-white"
      : isIncorrectSelection
        ? "border-red-700 data-[state=checked]:border-red-700 data-[state=checked]:bg-red-700 data-[state=checked]:text-white"
        : `border-brand-secondary data-[state=checked]:border-brand-primary data-[state=checked]:bg-brand-primary data-[state=checked]:text-white ${
            isMutedLocked ? "opacity-50" : ""
          }`;

  const selectionControl =
    questionType === "single" ? (
      <RadioGroupItem
        value={id}
        id={id}
        aria-labelledby={labelId}
        disabled={isLocked}
        onClick={(event) => event.stopPropagation()}
        className={
          showSingleVerdictIcon
            ? "sr-only"
            : `size-4.5 border-brand-secondary text-brand-primary focus-visible:ring-0 focus-visible:outline-none data-[state=checked]:border-brand-primary ${
                isMutedLocked ? "opacity-50" : ""
              }`
        }
      />
    ) : (
      <Checkbox
        id={id}
        aria-labelledby={labelId}
        checked={isSelected}
        onCheckedChange={!isLocked ? onSelect : undefined}
        disabled={isLocked}
        onClick={(event) => event.stopPropagation()}
        className={`size-4.5 focus-visible:ring-0 focus-visible:outline-none disabled:opacity-100 ${checkboxStateStyle}`}
      />
    );

  return (
    <div
      onClick={() => {
        if (!isLocked) onSelect();
      }}
      className={`flex min-h-13 items-center gap-3.5 rounded-xl px-4 py-3.5 text-sm transition-colors ${appearance} ${
        isLocked
          ? "cursor-default"
          : "cursor-pointer hover:border-brand-primary/60 hover:bg-brand-surface has-focus-visible:border-brand-primary-dark has-focus-visible:ring-2 has-focus-visible:ring-brand-primary-dark"
      }`}
    >
      {selectionControl}

      {showSingleVerdictIcon && isCorrectOption && (
        <span
          aria-hidden="true"
          className="inline-flex size-4.5 shrink-0 items-center justify-center rounded-full border-[1.5px] border-emerald-700 text-emerald-700"
        >
          <Check className="size-3 stroke-[2.75]" />
        </span>
      )}

      {showSingleVerdictIcon && isIncorrectSelection && (
        <span
          aria-hidden="true"
          className="inline-flex size-4.5 shrink-0 items-center justify-center rounded-full border-[1.5px] border-red-700 text-red-700"
        >
          <X className="size-3 stroke-[2.75]" />
        </span>
      )}

      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
        <span
          className={`flex min-w-0 items-center gap-3 leading-5 ${
            isSelected ||
            isCorrectOption ||
            isIncorrectSelection ||
            isMissedCorrectOption
              ? "font-semibold"
              : "font-normal"
          }`}
        >
          {choiceLabel && (
            <span
              className={`inline-flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-bold transition-colors ${letterBadgeAppearance}`}
            >
              {choiceLabel}
            </span>
          )}
          <span id={labelId}>{option}</span>
        </span>

        {isMissedCorrectOption ? (
          <span className="text-xs font-bold text-amber-800">
            Missed correct answer
          </span>
        ) : isCorrectOption ? (
          <span className="text-xs font-bold text-emerald-800">Correct</span>
        ) : isIncorrectSelection ? (
          <span className="text-xs font-bold text-red-700">Incorrect</span>
        ) : (
          isSelected && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-primary">
              <Check aria-hidden="true" className="size-3.5 stroke-[2.5]" />
              Selected
            </span>
          )
        )}
      </div>
    </div>
  );
}