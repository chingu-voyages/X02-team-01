"use client";

import { useState } from "react";
import { Eye, EyeOff, Plus, X } from "lucide-react";

import MarkdownPreview from "@/shared/components/feedback/MarkdownPreview";
import type { AdminQuestionType } from "@/features/admin/question-bank/types/admin-question-api.types";
import type { CriterionState } from "@/features/admin/question-bank/utils/question-form-utils";

interface WrittenRubricEditorProps {
  questionType: Exclude<AdminQuestionType, "multiple_choice">;
  expectedAnswer: string;
  rubric: CriterionState[];
  criteriaMarkdown: string;
  disabled: boolean;
  expectedAnswerError?: string;
  rubricError?: string;
  onExpectedAnswerChange: (value: string) => void;
  onAddCriterion: () => void;
  onUpdateCriterion: (
    id: string,
    patch: Partial<Omit<CriterionState, "id">>,
  ) => void;
  onRemoveCriterion: (id: string) => void;
  onCriteriaMarkdownChange: (value: string) => void;
}

export default function WrittenRubricEditor({
  questionType,
  expectedAnswer,
  rubric,
  criteriaMarkdown,
  disabled,
  expectedAnswerError,
  rubricError,
  onExpectedAnswerChange,
  onAddCriterion,
  onUpdateCriterion,
  onRemoveCriterion,
  onCriteriaMarkdownChange,
}: WrittenRubricEditorProps) {
  const [showModelAnswerPreview, setShowModelAnswerPreview] = useState(false);
  const [showCriteriaPreview, setShowCriteriaPreview] = useState(false);

  const totalPoints = rubric
    .filter((criterion) => criterion.name.trim())
    .reduce((total, criterion) => total + Number(criterion.points || 0), 0);

  return (
    <div className="mt-5 space-y-5 border-t border-brand-border pt-5">
      {/* Model Answer */}
      <div>
        <div className="flex items-center justify-between gap-3">
          <label className="block text-xs font-semibold text-brand-text/80 sm:text-sm">
            Model answer *
          </label>

          <button
            type="button"
            onClick={() => setShowModelAnswerPreview((current) => !current)}
            className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 py-1 text-xs font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface"
          >
            {showModelAnswerPreview ? (
              <EyeOff
                aria-hidden="true"
                className="size-3.5 text-brand-primary"
              />
            ) : (
              <Eye aria-hidden="true" className="size-3.5 text-brand-primary" />
            )}
            <span>
              {showModelAnswerPreview ? "Edit Markdown" : "Preview Markdown"}
            </span>
          </button>
        </div>

        <textarea
          value={expectedAnswer}
          disabled={disabled}
          onChange={(event) => onExpectedAnswerChange(event.target.value)}
          placeholder="Enter the model answer (Markdown supported)..."
          rows={3}
          className="mt-1.5 w-full resize-y rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2.5 text-base font-normal text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:bg-brand-surface/70 sm:text-sm"
        />

        {showModelAnswerPreview && expectedAnswer.trim() && (
          <div className="mt-2 rounded-xl border border-brand-border bg-brand-surface/30 p-3.5">
            <MarkdownPreview content={expectedAnswer} />
          </div>
        )}

        {expectedAnswerError && (
          <span className="mt-1.5 block text-xs font-medium text-red-700">
            {expectedAnswerError}
          </span>
        )}
      </div>

      {/* Scoring Criteria */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-brand-text/80 sm:text-sm">
            Scoring criteria *
          </p>

          <p className="rounded-full bg-brand-surface px-2.5 py-0.5 text-xs font-medium text-brand-text/75">
            Total:{" "}
            <span className="font-bold text-brand-primary">
              {totalPoints} points
            </span>
          </p>
        </div>

        <p className="mt-1 text-xs text-brand-text/65">
          Each criterion awards a positive number of points; the total is the
          maximum score a reviewer can award.
        </p>

        <div className="mt-3 space-y-2.5">
          {rubric.map((criterion, index) => (
            <div key={criterion.id} className="flex items-center gap-3">
              <input
                value={criterion.name}
                disabled={disabled}
                onChange={(event) =>
                  onUpdateCriterion(criterion.id, {
                    name: event.target.value,
                  })
                }
                placeholder={`Criterion ${index + 1} (e.g. Identifies both concepts)`}
                aria-label={`Criterion ${index + 1} name`}
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2 text-base font-normal text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:bg-brand-surface/70 sm:text-sm"
              />

              <input
                type="number"
                min={1}
                step={1}
                value={criterion.points}
                disabled={disabled}
                onChange={(event) =>
                  onUpdateCriterion(criterion.id, {
                    points: event.target.value,
                  })
                }
                aria-label={`Criterion ${index + 1} points`}
                className="min-h-11 w-20 rounded-xl border border-brand-border bg-brand-surface/35 px-3 py-2 text-base font-normal text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:bg-brand-surface/70 sm:text-sm"
              />

              {rubric.length > 1 && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onRemoveCriterion(criterion.id)}
                  aria-label={`Remove criterion ${index + 1}`}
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
          disabled={disabled || rubric.length >= 20}
          onClick={onAddCriterion}
          className="mt-4 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-brand-border bg-white px-4 py-2 text-xs font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface disabled:opacity-40 sm:text-sm"
        >
          <Plus aria-hidden="true" className="size-4 text-brand-primary" />
          <span>Add criterion</span>
        </button>

        {rubricError && (
          <p className="mt-3 text-xs font-medium text-red-700">{rubricError}</p>
        )}
      </div>

      {/* Scoring Criteria Markdown */}
      <div>
        <div className="flex items-center justify-between gap-3">
          <label className="block text-xs font-semibold text-brand-text/80 sm:text-sm">
            Scoring criteria details (Markdown, optional)
          </label>

          <button
            type="button"
            onClick={() => setShowCriteriaPreview((current) => !current)}
            className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 py-1 text-xs font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface"
          >
            {showCriteriaPreview ? (
              <EyeOff
                aria-hidden="true"
                className="size-3.5 text-brand-primary"
              />
            ) : (
              <Eye aria-hidden="true" className="size-3.5 text-brand-primary" />
            )}
            <span>
              {showCriteriaPreview ? "Edit Markdown" : "Preview Markdown"}
            </span>
          </button>
        </div>

        <textarea
          value={criteriaMarkdown}
          disabled={disabled}
          onChange={(event) => onCriteriaMarkdownChange(event.target.value)}
          placeholder={
            questionType === "essay"
              ? "Write the full scoring rubric in Markdown (recommended for essays)..."
              : "Optional longer criteria guidance in Markdown..."
          }
          rows={questionType === "essay" ? 6 : 3}
          className="mt-1.5 w-full resize-y rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2.5 text-base font-normal text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:bg-brand-surface/70 sm:text-sm"
        />

        {showCriteriaPreview && criteriaMarkdown.trim() && (
          <div className="mt-2 rounded-xl border border-brand-border bg-brand-surface/30 p-3.5">
            <MarkdownPreview content={criteriaMarkdown} />
          </div>
        )}
      </div>
    </div>
  );
}
