import { ApiError } from "@/shared/api/api-client";
import type { PracticeExamStatus } from "@/features/admin/exam-management/types/admin-practice-exam-api.types";

export type LoadState = "loading" | "ready" | "error";
export type StatusFilter = "all" | PracticeExamStatus;
export type ExamAction = "publish" | "unpublish" | "delete";
export type FieldKey = "name" | "certification" | "category" | "questionCount";
export type FieldErrors = Partial<Record<FieldKey, string>>;

export type ActionProblem = {
  area: "list" | "details" | "delete";
  title: string;
  message: string;
  examId?: string;
  refreshList?: boolean;
};

export const fieldOrder: FieldKey[] = [
  "name",
  "certification",
  "category",
  "questionCount",
];

export const fieldMessages: Record<FieldKey, string> = {
  name: "Enter an exam name (1–255 characters).",
  certification: "Select a certification.",
  category: "Select a category in the chosen certification.",
  questionCount: "Enter a whole-number question count from 1 to 100.",
};

const apiFieldNames: Record<string, FieldKey> = {
  name: "name",
  certification_id: "certification",
  category_id: "category",
  question_count: "questionCount",
};

export function validationErrors(
  error: unknown,
  countOnly: boolean,
): FieldErrors {
  if (!(error instanceof ApiError)) return {};

  if (
    !countOnly &&
    error.status === 409 &&
    (error.detail === "Exam name already exists in category" ||
      error.message === "Exam name already exists in category")
  ) {
    return {
      name: "An exam with this name already exists in this category. Choose another name.",
    };
  }

  if (error.status !== 422 || !Array.isArray(error.detail)) return {};

  const errors: FieldErrors = {};
  for (const issue of error.detail) {
    if (!issue || typeof issue !== "object" || !Array.isArray(issue.loc)) {
      continue;
    }
    const apiField = issue.loc[issue.loc.length - 1];
    if (
      typeof apiField !== "string" ||
      !Object.prototype.hasOwnProperty.call(apiFieldNames, apiField)
    ) {
      continue;
    }
    const field = apiFieldNames[apiField];
    if (field && (!countOnly || field === "questionCount")) {
      errors[field] = fieldMessages[field];
    }
  }
  return errors;
}

export function fieldClass(invalid: boolean): string {
  return `mt-1.5 min-h-11 w-full min-w-0 scroll-mt-24 rounded-xl border px-3.5 py-2 text-base text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-brand-surface/70 disabled:opacity-60 sm:text-sm ${
    invalid
      ? "border-red-600 bg-red-50/40 focus-visible:ring-red-600"
      : "border-brand-border bg-brand-surface/35 focus-visible:ring-brand-primary"
  }`;
}

export function statusLabel(status: PracticeExamStatus): string {
  return status === "draft"
    ? "Draft"
    : status === "published"
      ? "Published"
      : "Unpublished";
}

export function statusStyle(status: PracticeExamStatus): string {
  return status === "published"
    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
    : status === "draft"
      ? "border-brand-accent/40 bg-brand-accent-tint text-amber-950"
      : "border-brand-border bg-brand-surface/80 text-brand-text/75";
}

export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.status === 403) {
    return "Administrator access is required to manage practice exams.";
  }
  if (error instanceof ApiError && error.status === 422) {
    return "Check the exam configuration and try again.";
  }
  if (error instanceof ApiError && error.status >= 500) {
    return `${fallback} The service is temporarily unavailable. Try again in a moment.`;
  }
  if (error instanceof TypeError) {
    return `${fallback} Check your connection and try again.`;
  }
  return error instanceof Error ? error.message : fallback;
}
