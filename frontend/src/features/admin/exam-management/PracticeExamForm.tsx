"use client";

import type { FormEvent, ReactNode, RefObject } from "react";
import { AlertCircle, Loader2 } from "lucide-react";

import ExamQuestionMixFields from "@/features/admin/exam-management/ExamQuestionMixFields";
import type {
  AdminCategory,
  AdminCertification,
} from "@/types/admin-catalog-api.types";
import type { AdminPracticeExam } from "@/types/admin-practice-exam-api.types";
import { ErrorNotice, FieldError } from "./ExamFeedbackAlerts";
import {
  fieldClass,
  fieldOrder,
  type FieldErrors,
  type FieldKey,
} from "@/lib/exam-management-utils";

interface PracticeExamFormProps {
  token: string;
  editingExam: AdminPracticeExam | null;
  certifications: AdminCertification[];
  matchingCategories: AdminCategory[];
  name: string;
  certificationId: string;
  categoryId: string;
  questionCount: string;
  exactQuestionMix: boolean;
  shortAnswerCount: string;
  essayCount: string;
  formError: string;
  conflictNotice?: ReactNode;
  fieldErrors: FieldErrors;
  saving: boolean;
  actionBusy: boolean;
  countOnly: boolean;
  availableQuestionCount: number | null;
  exceedsAvailableQuestions: boolean;
  nameInputRef: RefObject<HTMLInputElement | null>;
  countInputRef: RefObject<HTMLInputElement | null>;
  certificationInputRef: RefObject<HTMLSelectElement | null>;
  categoryInputRef: RefObject<HTMLSelectElement | null>;
  formFeedbackRef: RefObject<HTMLDivElement | null>;
  onNameChange: (value: string) => void;
  onCertificationChange: (value: string) => void;
  onCategoryChange: (value: string) => void;
  onQuestionCountChange: (value: string) => void;
  onExactQuestionMixChange: (value: boolean) => void;
  onShortAnswerCountChange: (value: string) => void;
  onEssayCountChange: (value: string) => void;
  onClearFieldError: (...fields: FieldKey[]) => void;
  onClearFormFeedback: () => void;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

export default function PracticeExamForm({
  token,
  editingExam,
  certifications,
  matchingCategories,
  name,
  certificationId,
  categoryId,
  questionCount,
  exactQuestionMix,
  shortAnswerCount,
  essayCount,
  formError,
  conflictNotice,
  fieldErrors,
  saving,
  actionBusy,
  countOnly,
  availableQuestionCount,
  exceedsAvailableQuestions,
  nameInputRef,
  countInputRef,
  certificationInputRef,
  categoryInputRef,
  formFeedbackRef,
  onNameChange,
  onCertificationChange,
  onCategoryChange,
  onQuestionCountChange,
  onExactQuestionMixChange,
  onShortAnswerCountChange,
  onEssayCountChange,
  onClearFieldError,
  onClearFormFeedback,
  onCancel,
  onSubmit,
}: PracticeExamFormProps) {
  const hasFieldErrors = fieldOrder.some((field) =>
    Boolean(fieldErrors[field]),
  );
  const countError = fieldErrors.questionCount;

  return (
    <form
      id={editingExam ? "edit-practice-exam" : "create-practice-exam"}
      aria-labelledby="exam-form-heading"
      aria-busy={saving}
      noValidate
      onSubmit={onSubmit}
      className="min-w-0 rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6"
    >
      <div className="border-b border-brand-border pb-4">
        <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
          {editingExam ? "Exam Configuration" : "New Draft Exam"}
        </p>
        <h2
          id="exam-form-heading"
          className="mt-1 text-lg font-bold text-brand-text sm:text-xl"
        >
          {editingExam ? "Edit practice exam" : "Create a practice exam"}
        </h2>
        <p className="mt-1 text-xs leading-5 text-brand-text/70 sm:text-sm">
          {countOnly
            ? "Only the question count and mix can be changed for an unpublished exam. Existing attempts retain their original questions and order."
            : editingExam
              ? "Update this draft configuration. Saving does not publish the exam."
              : "Exams start as Draft. Publication requires valid configuration and enough published questions."}
        </p>
        {editingExam && (
          <p className="mt-2.5 inline-flex rounded-full bg-brand-surface px-3 py-1 text-xs font-semibold text-brand-primary wrap-anywhere">
            Editing: {editingExam.name}
          </p>
        )}
      </div>

      {conflictNotice && (
        <div ref={formFeedbackRef} tabIndex={-1} className="mt-4 scroll-mt-24 outline-offset-2 focus-visible:outline-2">
          {conflictNotice}
        </div>
      )}
      {!conflictNotice && (hasFieldErrors || formError) && (
        <div
          ref={formFeedbackRef}
          tabIndex={-1}
          className="mt-4 scroll-mt-24 outline-offset-2 focus-visible:outline-2"
        >
          {hasFieldErrors ? (
            <ErrorNotice
              title="Check the highlighted fields"
              message="Correct the indicated fields before saving."
            />
          ) : (
            <ErrorNotice
              title={
                editingExam ? "Could not save changes" : "Could not create exam"
              }
              message={formError}
            />
          )}
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="min-w-0 sm:col-span-2">
          <label
            htmlFor="exam-name"
            className="block text-xs font-semibold text-brand-text/80 sm:text-sm"
          >
            Exam name
          </label>
          <input
            id="exam-name"
            ref={nameInputRef}
            disabled={saving || countOnly}
            type="text"
            maxLength={255}
            required
            value={name}
            aria-invalid={Boolean(fieldErrors.name) || undefined}
            aria-describedby={fieldErrors.name ? "exam-name-error" : undefined}
            onChange={(event) => {
              onNameChange(event.target.value);
              onClearFieldError("name");
            }}
            placeholder="Science practice"
            className={fieldClass(Boolean(fieldErrors.name))}
          />
          <FieldError id="exam-name-error" message={fieldErrors.name} />
        </div>

        <div className="min-w-0">
          <label
            htmlFor="exam-certification"
            className="block text-xs font-semibold text-brand-text/80 sm:text-sm"
          >
            Certification
          </label>
          <select
            id="exam-certification"
            ref={certificationInputRef}
            aria-invalid={Boolean(fieldErrors.certification) || undefined}
            aria-describedby={
              fieldErrors.certification ? "exam-certification-error" : undefined
            }
            disabled={saving || countOnly}
            value={certificationId}
            onChange={(event) => {
              onCertificationChange(event.target.value);
              onCategoryChange("");
              onClearFieldError("certification", "category");
            }}
            required
            className={fieldClass(Boolean(fieldErrors.certification))}
          >
            <option value="">Select a certification</option>
            {certifications.map((certification) => (
              <option key={certification.id} value={certification.id}>
                {certification.name}
              </option>
            ))}
          </select>
          <FieldError
            id="exam-certification-error"
            message={fieldErrors.certification}
          />
        </div>

        <div className="min-w-0">
          <label
            htmlFor="exam-category"
            className="block text-xs font-semibold text-brand-text/80 sm:text-sm"
          >
            Category
          </label>
          <select
            id="exam-category"
            ref={categoryInputRef}
            value={categoryId}
            aria-invalid={Boolean(fieldErrors.category) || undefined}
            aria-describedby={
              fieldErrors.category
                ? "exam-category-error exam-category-help"
                : "exam-category-help"
            }
            onChange={(event) => {
              onCategoryChange(event.target.value);
              onClearFieldError("category");
            }}
            required
            disabled={
              saving ||
              countOnly ||
              !certificationId ||
              matchingCategories.length === 0
            }
            className={fieldClass(Boolean(fieldErrors.category))}
          >
            <option value="">Select a category</option>
            {matchingCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          <FieldError id="exam-category-error" message={fieldErrors.category} />
          <p
            id="exam-category-help"
            className="mt-1.5 text-xs text-brand-text/65"
          >
            {!certificationId
              ? "Choose a certification first."
              : matchingCategories.length === 0 && !countOnly
                ? "Create a category under Catalog first."
                : "Categories belong to the selected certification."}
          </p>
        </div>

        <div className="min-w-0 sm:col-span-2">
          <label
            htmlFor="exam-question-count"
            className="block text-xs font-semibold text-brand-text/80 sm:text-sm"
          >
            Question count (1–100)
          </label>
          <input
            id="exam-question-count"
            ref={countInputRef}
            disabled={saving}
            aria-invalid={Boolean(countError) || undefined}
            aria-describedby={
              countError
                ? "exam-count-error exam-count-help exam-count-availability"
                : "exam-count-help exam-count-availability"
            }
            type="number"
            inputMode="numeric"
            min={1}
            max={100}
            step={1}
            required
            value={questionCount}
            onChange={(event) => {
              onQuestionCountChange(event.target.value);
              onClearFieldError("questionCount");
            }}
            className={`${fieldClass(Boolean(countError))} sm:max-w-xs`}
          />
          <FieldError id="exam-count-error" message={countError} />
          <p id="exam-count-help" className="mt-1.5 text-xs text-brand-text/65">
            Enter a whole number from 1 to 100. Changes apply to future attempts
            only.
          </p>

          <div
            id="exam-count-availability"
            aria-live="polite"
            className="mt-3 space-y-2 text-xs sm:text-sm"
          >
            {availableQuestionCount !== null ? (
              <>
                <p className="text-brand-text/80">
                  Last checked:{" "}
                  <strong className="text-brand-text">
                    {availableQuestionCount} eligible published questions
                  </strong>{" "}
                  in this category.
                </p>
                {exceedsAvailableQuestions && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 text-amber-950">
                    <AlertCircle
                      className="mt-0.5 size-5 shrink-0 text-amber-800"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 space-y-1">
                      <p className="font-semibold">
                        Not enough eligible questions
                      </p>
                      <p>
                        Requested {Number(questionCount)}; available{" "}
                        {availableQuestionCount}. Add{" "}
                        {Number(questionCount) - availableQuestionCount}{" "}
                        eligible questions or reduce the count.
                      </p>
                      <p>
                        You can save this configuration, but publishing requires
                        enough eligible questions.
                      </p>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="text-brand-text/65">
                See the question mix below for live availability by type.
              </p>
            )}
          </div>
        </div>
      </div>

      <ExamQuestionMixFields
        token={token}
        certificationId={certificationId}
        categoryId={categoryId}
        total={questionCount}
        shortAnswers={shortAnswerCount}
        essays={essayCount}
        exact={exactQuestionMix}
        allowAutomatic={Boolean(
          editingExam &&
          (editingExam.short_answer_count ?? null) === null &&
          (editingExam.essay_count ?? null) === null,
        )}
        disabled={saving}
        onExactChange={(value) => {
          onExactQuestionMixChange(value);
          onClearFormFeedback();
        }}
        onShortAnswersChange={(value) => {
          onShortAnswerCountChange(value);
          onClearFormFeedback();
        }}
        onEssaysChange={(value) => {
          onEssayCountChange(value);
          onClearFormFeedback();
        }}
      />

      <div className="mt-6 flex flex-col-reverse gap-2.5 border-t border-brand-border pt-4 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="min-h-11 cursor-pointer rounded-xl border border-brand-border bg-white px-5 py-2.5 text-sm font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface disabled:opacity-50"
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={actionBusy}
          className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-primary px-6 py-2.5 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark disabled:opacity-50"
        >
          {saving && (
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          )}
          <span>
            {saving
              ? editingExam
                ? "Saving..."
                : "Creating..."
              : editingExam
                ? "Save changes"
                : "Create draft"}
          </span>
        </button>
      </div>
    </form>
  );
}
