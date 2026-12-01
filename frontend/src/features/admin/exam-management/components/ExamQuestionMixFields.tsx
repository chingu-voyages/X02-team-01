"use client";

import { useEffect, useState } from "react";

import { ApiError } from "@/shared/api/api-client";
import {
  getQuestionTypeAvailability,
  type QuestionTypeAvailability,
} from "@/features/admin/exam-management/api/exam-question-mix-api";
import {
  questionMixSummary,
  validateQuestionMix,
} from "@/features/admin/exam-management/domain/exam-question-mix";

type Props = {
  token: string;
  certificationId: string;
  categoryId: string;
  total: string;
  shortAnswers: string;
  essays: string;
  exact: boolean;
  allowAutomatic: boolean;
  disabled: boolean;
  onExactChange: (value: boolean) => void;
  onShortAnswersChange: (value: string) => void;
  onEssaysChange: (value: string) => void;
};

type AvailabilityState = {
  scope: string;
  data?: QuestionTypeAvailability;
  error?: string;
};

export default function ExamQuestionMixFields({
  token,
  certificationId,
  categoryId,
  total,
  shortAnswers,
  essays,
  exact,
  allowAutomatic,
  disabled,
  onExactChange,
  onShortAnswersChange,
  onEssaysChange,
}: Props) {
  const [retry, setRetry] = useState(0);
  const [availability, setAvailability] = useState<AvailabilityState | null>(
    null,
  );

  const scope = JSON.stringify([token, certificationId, categoryId, retry]);
  const hasScope = Boolean(token && certificationId && categoryId);
  const active = availability?.scope === scope ? availability : null;
  const validation = validateQuestionMix(total, shortAnswers, essays);
  const counts = validation.counts;

  useEffect(() => {
    if (!token || !certificationId || !categoryId) return;
    let cancelled = false;
    getQuestionTypeAvailability(token, certificationId, categoryId)
      .then((data) => {
        if (!cancelled) setAvailability({ scope, data });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message =
          error instanceof ApiError &&
          (error.status === 401 || error.status === 403)
            ? "Your administrator session could not be verified. Sign in again before publishing."
            : "Could not check question availability. Your entered counts have been kept.";
        setAvailability({ scope, error: message });
      });
    return () => {
      cancelled = true;
    };
  }, [token, certificationId, categoryId, scope]);

  const shortages =
    exact && counts && active?.data
      ? (["multiple_choice", "short_answer", "essay"] as const).filter(
          (kind) => counts[kind] > active.data![kind],
        )
      : [];

  const labels = {
    multiple_choice: "multiple-choice",
    short_answer: "short-answer",
    essay: "essay",
  };

  const inputClass = (invalid: boolean) =>
    `mt-1.5 min-h-11 w-full min-w-0 rounded-xl border px-3.5 py-2 text-base text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:outline-none disabled:opacity-60 sm:text-sm ${
      invalid
        ? "border-red-600 bg-red-50/40 focus-visible:ring-red-600"
        : "border-brand-border bg-brand-surface/35 focus-visible:ring-brand-primary"
    }`;

  return (
    <fieldset
      className="mt-5 min-w-0 border-t border-brand-border pt-4"
      disabled={disabled}
    >
      <legend className="px-0 pr-2 text-xs font-bold uppercase tracking-wider text-brand-primary">
        Question mix
      </legend>

      {allowAutomatic && (
        <label className="mb-3 flex min-h-11 cursor-pointer items-center gap-2 text-sm text-brand-text">
          <input
            type="checkbox"
            checked={exact}
            onChange={(event) => onExactChange(event.target.checked)}
            className="size-4 accent-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2"
          />
          <span>Set exact question counts</span>
        </label>
      )}

      {!exact ? (
        <p className="text-sm text-brand-text/65">
          Automatic mix (existing exam). Its current selection behavior is
          preserved until you choose exact counts.
        </p>
      ) : (
        <>
          <p
            id="exam-question-mix-help"
            className="text-xs text-brand-text/65 sm:text-sm"
          >
            Set written-response counts; the remaining questions are multiple
            choice. Enter 0 to exclude a type.
          </p>

          <div className="mt-3 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="min-w-0">
              <label
                htmlFor="exam-short-answer-count"
                className="block text-xs font-semibold text-brand-text/80 sm:text-sm"
              >
                Short answers
              </label>
              <input
                id="exam-short-answer-count"
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                step={1}
                required
                value={shortAnswers}
                onChange={(event) => onShortAnswersChange(event.target.value)}
                aria-invalid={validation.field === "short_answer" || undefined}
                aria-describedby={`exam-question-mix-help exam-short-availability${
                  validation.field === "short_answer"
                    ? " exam-question-mix-error"
                    : ""
                }`}
                className={inputClass(validation.field === "short_answer")}
              />
              <p
                id="exam-short-availability"
                className="mt-1.5 text-xs text-brand-text/65"
              >
                {active?.data
                  ? `${active.data.short_answer} eligible`
                  : "Availability not yet confirmed"}
              </p>
            </div>

            <div className="min-w-0">
              <label
                htmlFor="exam-essay-count"
                className="block text-xs font-semibold text-brand-text/80 sm:text-sm"
              >
                Essay questions
              </label>
              <input
                id="exam-essay-count"
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                step={1}
                required
                value={essays}
                onChange={(event) => onEssaysChange(event.target.value)}
                aria-invalid={validation.field === "essay" || undefined}
                aria-describedby={`exam-question-mix-help exam-essay-availability${
                  validation.field === "essay" ? " exam-question-mix-error" : ""
                }`}
                className={inputClass(validation.field === "essay")}
              />
              <p
                id="exam-essay-availability"
                className="mt-1.5 text-xs text-brand-text/65"
              >
                {active?.data
                  ? `${active.data.essay} eligible`
                  : "Availability not yet confirmed"}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-xs font-semibold text-brand-text/80 sm:text-sm">
                Multiple-choice questions
              </p>
              <p className="mt-1.5 flex min-h-11 items-center rounded-xl border border-brand-border bg-brand-surface/60 px-3.5 py-2 text-base font-bold text-brand-primary sm:text-sm">
                {counts ? counts.multiple_choice : "—"}
              </p>
              <p className="mt-1.5 text-xs text-brand-text/65">
                Calculated automatically
                {active?.data
                  ? ` · ${active.data.multiple_choice} eligible`
                  : ""}
              </p>
            </div>
          </div>

          {validation.error && (
            <p
              id="exam-question-mix-error"
              className="mt-3 text-xs font-medium text-red-700 sm:text-sm"
            >
              {validation.error}
            </p>
          )}

          <p
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="mt-3 rounded-xl bg-brand-surface/50 px-3.5 py-2 text-xs font-semibold text-brand-text sm:text-sm"
          >
            {counts
              ? `${Number(total)} questions: ${questionMixSummary(counts)}.`
              : "Check the counts to see the question mix."}
          </p>

          <p className="mt-1.5 text-xs text-brand-text/65 sm:text-sm">
            {counts && counts.short_answer + counts.essay === 0
              ? "Multiple-choice-only exam. Final results are available after submission without manual review."
              : "Short answers and essays require review before final results are available."}
          </p>
        </>
      )}

      <div className="mt-3 text-xs text-brand-text/65 sm:text-sm">
        {!hasScope ? (
          <p>
            Select a certification and category to check available questions.
          </p>
        ) : !active ? (
          <p>Checking question availability…</p>
        ) : active.error ? (
          <div
            role="alert"
            className="space-y-2 rounded-xl border border-red-200 bg-red-50/90 p-3.5 text-red-900"
          >
            <p className="font-medium">{active.error}</p>
            <button
              type="button"
              onClick={() => setRetry((value) => value + 1)}
              className="min-h-10 cursor-pointer rounded-xl border border-brand-border bg-white px-3.5 py-1.5 text-xs font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none sm:text-sm"
            >
              Retry availability check
            </button>
          </div>
        ) : (
          active.data && (
            <div className="space-y-2">
              {(!active.data.certification_published ||
                !active.data.category_published) && (
                <p>
                  Publish the parent certification and category before
                  publishing this exam.
                </p>
              )}
              {shortages.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 text-amber-950">
                  <p className="font-semibold">
                    Not enough eligible questions for this mix
                  </p>
                  {shortages.map((kind) => (
                    <p key={kind}>
                      Requested {counts![kind]} {labels[kind]};{" "}
                      {active.data![kind]} eligible. Add{" "}
                      {counts![kind] - active.data![kind]} or reduce the count.
                    </p>
                  ))}
                  <p className="mt-1">
                    You can save this draft. Publishing requires enough
                    questions of each type.
                  </p>
                </div>
              )}
              <p className="text-xs">
                Availability is checked again when publishing and starting an
                exam.
              </p>
            </div>
          )
        )}
      </div>
    </fieldset>
  );
}
