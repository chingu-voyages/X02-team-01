"use client";

import { useState, type FormEvent } from "react";

import type { WrittenResponseDetail } from "@/types/exam-api.types";

import { primaryControlStyle } from "@/features/admin/manual-grading/utils/manual-grading-ui";

interface GradeSubmissionFormProps {
  detail: WrittenResponseDetail;
  submitting: boolean;
  submitError: string | null;
  success: string | null;
  onSubmitGrade: (score: string, feedback: string) => Promise<void>;
}

export default function GradeSubmissionForm({
  detail,
  submitting,
  submitError,
  success,
  onSubmitGrade,
}: GradeSubmissionFormProps) {
  const [score, setScore] = useState("");
  const [feedback, setFeedback] = useState("");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void onSubmitGrade(score, feedback);
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="space-y-4 rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6"
    >
      <div>
        <h2 className="text-base font-bold text-brand-text">
          {detail.current_grade ? "Revise final grade" : "Record final grade"}
        </h2>

        {detail.current_grade && (
          <p className="mt-1 text-sm text-brand-text/75">
            Current: {detail.current_grade.points_earned}/
            {detail.current_grade.max_points} by{" "}
            {detail.current_grade.grader_role ?? "unknown reviewer"}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="manual-score"
          className="block text-sm font-semibold text-brand-text"
        >
          Score (0–{detail.max_points})
        </label>
        <input
          id="manual-score"
          type="number"
          inputMode="numeric"
          min={0}
          max={detail.max_points}
          step={1}
          value={score}
          onChange={(event) => setScore(event.target.value)}
          className="mt-1.5 w-full rounded-xl border border-brand-border bg-white px-3.5 py-2 text-sm text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
        />
      </div>

      <div>
        <label
          htmlFor="manual-feedback"
          className="block text-sm font-semibold text-brand-text"
        >
          Feedback (optional)
        </label>
        <textarea
          id="manual-feedback"
          rows={4}
          maxLength={5000}
          value={feedback}
          onChange={(event) => setFeedback(event.target.value)}
          className="mt-1.5 w-full rounded-xl border border-brand-border bg-white px-3.5 py-2 text-sm text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className={`${primaryControlStyle} w-full sm:w-auto`}
      >
        {submitting ? "Saving..." : "Submit final grade"}
      </button>

      <p aria-live="polite" className="text-sm font-medium text-emerald-800">
        {success}
      </p>
      <p role="alert" className="text-sm font-medium text-red-700">
        {submitError}
      </p>
    </form>
  );
}
