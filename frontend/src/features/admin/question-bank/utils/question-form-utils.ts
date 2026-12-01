import { ApiError } from "@/shared/api/api-client";
import type { AdminQuestionDetail } from "@/features/admin/question-bank/types/admin-question-api.types";

export const maxImageBytes = 5 * 1024 * 1024;

export const allowedImageTypes = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export type OptionState = {
  id: string;
  text: string;
  isCorrect: boolean;
};

export type CriterionState = {
  id: string;
  name: string;
  points: string;
};

export type FormErrors = {
  category?: string;
  questionText?: string;
  options?: string;
  explanation?: string;
  expectedAnswer?: string;
  rubric?: string;
  image?: string;
};

export function shortQuestionId(id: string): string {
  return `Q-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

export function optionId(index: number): string {
  return `option-${index + 1}`;
}

export function initialOptions(question?: AdminQuestionDetail): OptionState[] {
  if (
    question?.question_type === "multiple_choice" &&
    question.options.length > 0
  ) {
    return question.options.map((option, index) => ({
      id: optionId(index),
      text: option.option_text,
      isCorrect: option.is_correct,
    }));
  }

  return Array.from({ length: 4 }, (_, index) => ({
    id: optionId(index),
    text: "",
    isCorrect: false,
  }));
}

export function initialRubric(
  question?: AdminQuestionDetail,
): CriterionState[] {
  if (
    question &&
    question.question_type !== "multiple_choice" &&
    (question.rubric?.length ?? 0) > 0
  ) {
    return (question.rubric ?? []).map((criterion, index) => ({
      id: `criterion-${index + 1}`,
      name: criterion.name,
      points: String(criterion.points),
    }));
  }

  return [
    {
      id: "criterion-1",
      name: "Correct response",
      points: "1",
    },
  ];
}

export function questionErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "Unable to save the question. Please try again.";
  }

  if (error.status === 403) {
    return "You do not have permission to save this question.";
  }

  if (error.status === 404) {
    return "This question no longer exists or is outside your permitted scope.";
  }

  if (error.status === 409) {
    if (typeof error.detail === "string") {
      return error.detail;
    }

    return "This question cannot be edited in its current state.";
  }

  if (error.status === 422) {
    return "Review the required fields and answer configuration before saving.";
  }

  return "Unable to save the question. Please try again.";
}

export function imageErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "The question was saved, but the image could not be updated.";
  }

  if (
    error.status === 413 ||
    error.status === 415 ||
    error.status === 422 ||
    error.status === 409
  ) {
    if (typeof error.detail === "string") {
      return error.detail;
    }
  }

  if (error.status === 503) {
    return "The question was saved, but image storage is temporarily unavailable.";
  }

  return "The question was saved, but the image could not be updated.";
}
