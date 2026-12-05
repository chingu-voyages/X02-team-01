"use client";

import { useEffect, useRef, useState } from "react";
import { getManagedQuestion } from "@/lib/admin-question-api";
import { ApiError } from "@/lib/api-client";
import type { AdminQuestionDetail } from "@/types/admin-question-api.types";
import type { QuestionDraftFields, QuestionDraftMedia } from "./questionDraft";

type Props = {
  token: string;
  questionId: string;
  message: string;
  latestHref: string;
  draft: QuestionDraftFields;
  categoryName: string;
  media: QuestionDraftMedia;
};

type Comparison =
  | { status: "idle" | "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; question: AdminQuestionDetail };

function unsavedSnapshot(draft: QuestionDraftFields, categoryName: string, media: QuestionDraftMedia) {
  const image = media.selectedImage ? `Selected file: ${media.selectedImage.name} (file not included in text)`
    : media.removeExistingImage ? "Remove existing image" : media.existingImage ? "Keep existing image" : "None";
  return [
    `Category: ${categoryName}`, `Difficulty: ${draft.difficulty}`, `Type: ${draft.questionType}`,
    `Question prompt:\n${draft.questionText}`,
    ...(draft.questionType === "multiple_choice" ? [
      `Multiple answers allowed: ${draft.allowsMultipleAnswers ? "Yes" : "No"}`,
      `Answer options:\n${draft.options.map((option, index) => `${index + 1}. ${option.text}${option.isCorrect ? " (correct)" : ""}`).join("\n")}`,
    ] : [
      ...(draft.questionType === "short_answer"
        ? [`AI assistance: ${draft.aiAssistanceEnabled !== false ? "Enabled" : "Disabled"}`]
        : []),
      `Expected answer:\n${draft.expectedAnswer}`,
      `Rubric:\n${draft.rubric.map((criterion) => `${criterion.name}: ${criterion.points} points`).join("\n")}`,
      `Scoring criteria:\n${draft.criteriaMarkdown}`,
    ]),
    `Explanation:\n${draft.explanation}`, `Image: ${image}`, `Image alt text: ${media.imageAltText}`,
  ].join("\n\n");
}

function savedSnapshot(question: AdminQuestionDetail) {
  return [
    `Version ${question.version_number} · ${question.review_status} · ${question.publication_status}`,
    `Category: ${question.category_name ?? "None"}`, `Difficulty: ${question.difficulty}`, `Type: ${question.question_type}`,
    `Question prompt:\n${question.question_text}`,
    ...(question.question_type === "multiple_choice" ? [
      `Multiple answers allowed: ${question.allows_multiple_answers ? "Yes" : "No"}`,
      `Answer options:\n${question.options.map((option) => `${option.position}. ${option.option_text}${option.is_correct ? " (correct)" : ""}`).join("\n")}`,
    ] : [
      ...(question.question_type === "short_answer"
        ? [`AI assistance: ${question.ai_assistance_enabled !== false ? "Enabled" : "Disabled"}`]
        : []),
      `Expected answer:\n${question.expected_answer ?? ""}`,
      `Rubric:\n${(question.rubric ?? []).map((criterion) => `${criterion.name}: ${criterion.points} points`).join("\n")}`,
      `Scoring criteria:\n${question.criteria_markdown ?? ""}`,
    ]),
    `Explanation:\n${question.explanation ?? ""}`,
    `Images:\n${question.images.map((image) => image.alt_text).join("\n") || "None"}`,
  ].join("\n\n");
}

/** Read-only conflict recovery. Never changes the original edit precondition. */
export default function QuestionEditConflict({ token, questionId, message, latestHref, draft, categoryName, media }: Props) {
  const [comparison, setComparison] = useState<Comparison>({ status: "idle" });
  const request = useRef<object | null>(null);
  useEffect(() => () => { request.current = null; }, [token, questionId]);

  async function compare() {
    if (request.current) return;
    const identity = {};
    request.current = identity;
    setComparison({ status: "loading" });
    try {
      const question = await getManagedQuestion(token, questionId);
      if (request.current !== identity) return;
      if (question.question_id !== questionId) throw new Error("Unexpected question");
      setComparison({ status: "ready", question });
    } catch (error: unknown) {
      if (request.current !== identity) return;
      const message = error instanceof ApiError && error.status === 401
        ? "Your session has expired. Copy your changes before signing in again."
        : error instanceof ApiError && (error.status === 403 || error.status === 404)
          ? "The latest question is no longer accessible. Copy your changes before leaving."
          : "Unable to load the latest version. Try again.";
      setComparison({ status: "error", message });
    } finally {
      if (request.current === identity) request.current = null;
    }
  }

  const controlClass = "inline-flex min-h-11 items-center justify-center rounded-xl border border-brand-border bg-white px-4 py-2 font-semibold text-brand-primary hover:bg-brand-surface focus-visible:ring-2 focus-visible:ring-brand-primary disabled:opacity-50";
  const snapshotClass = "mt-2 min-h-48 w-full min-w-0 resize-y rounded-xl border border-brand-border bg-white p-3 text-base text-brand-text focus-visible:ring-2 focus-visible:ring-brand-primary sm:text-sm";

  return (
    <section aria-label="Question conflict recovery" className="space-y-3 rounded-2xl border border-brand-accent/40 bg-brand-accent-tint/75 p-4 text-sm text-amber-950">
      <div role="alert">
        <p className="font-semibold">This question has changed or can no longer be edited.</p>
        <p>{message} Your unsaved changes are still in this editor.</p>
      </div>
      <p>Compare the latest saved question here. Copy your changes before leaving this editor; then open a fresh editor and reapply the changes you still want. Selected image files must be chosen again.</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <button type="button" className={controlClass} onClick={() => void compare()} disabled={comparison.status === "loading"}>
          {comparison.status === "loading" ? "Loading latest version..." : comparison.status === "ready" ? "Refresh latest version" : "Compare latest version"}
        </button>
        <a href={latestHref} target="_blank" rel="noopener noreferrer" className={controlClass}>
          View latest version (new tab)
        </a>
      </div>
      <p className="text-xs">A new tab may require signing in again. The comparison here uses your current session.</p>
      {comparison.status === "loading" && <p role="status">Loading saved question...</p>}
      {comparison.status === "error" && <p role="status">{comparison.message}</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        <label className="min-w-0 font-semibold">
          Your unsaved changes
          <textarea readOnly rows={10} value={unsavedSnapshot(draft, categoryName, media)} className={snapshotClass} />
        </label>
        {comparison.status === "ready" && (
          <label className="min-w-0 font-semibold">
            Latest saved question
            <textarea readOnly rows={10} value={savedSnapshot(comparison.question)} className={snapshotClass} />
          </label>
        )}
      </div>
      <p className="text-xs">Select and copy the text to keep a separate copy. Comparing never enables saving an outdated draft.</p>
    </section>
  );
}
