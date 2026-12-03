import { validateEssayResponse } from "@/lib/essay-response";
import type {
  AnswerSubmission,
  ExamAttempt,
  ExamQuestion,
  FeedbackEntry,
  QuestionFeedback,
  ResponseBlock,
} from "@/types/exam-api.types";

/** One definition shared by submission and the question navigator. */
export function isWrittenQuestion(type: ExamQuestion["question_type"]): boolean {
  return type === "short_answer" || type === "essay";
}

export function answerValidationMessage(
  type: ExamQuestion["question_type"],
  text: string,
  selectedOptionIds: readonly string[],
): string {
  if (type === "essay") {
    const validation = validateEssayResponse(text);
    if (validation.isOverLimit) {
      const excess = -validation.remainingCharacters;
      return `Remove ${excess.toLocaleString("en-US")} character${excess === 1 ? "" : "s"} to enable Submit answer.`;
    }
    if (validation.isBlank) return "Enter a response to enable Submit answer.";
    return "";
  }
  if (type === "short_answer") {
    return text.trim() ? "" : "Enter an answer before submitting.";
  }
  return selectedOptionIds.length ? "" : "Choose an answer before submitting.";
}

/** Essay text is exact: never trim, truncate or normalize it before saving. */
export function buildAnswerSubmission(
  type: ExamQuestion["question_type"],
  text: string,
  selectedOptionIds: readonly string[],
): AnswerSubmission {
  if (type === "essay") {
    return { selected_option_ids: null, text_response: text };
  }
  if (type === "short_answer") {
    // Preserve the existing short-answer contract.
    return { selected_option_ids: null, text_response: text.trim() || null };
  }
  return { selected_option_ids: [...selectedOptionIds], text_response: null };
}

/** A success belonging to a different question must never lock this draft. */
export function isMatchingSubmission(
  feedback: QuestionFeedback,
  attemptId: string,
  questionId: string,
): boolean {
  return Boolean(
    feedback &&
      feedback.is_submitted === true &&
      feedback.question_version_id === questionId &&
      // Older fixtures omit this; the current API includes it.
      (feedback.attempt_id === undefined || feedback.attempt_id === attemptId),
  );
}

/** Recover only a matching locked answer at the next acknowledged revision. */
export function findConfirmedSubmission(
  latest: ExamAttempt,
  attemptId: string,
  questionId: string,
  expected: number,
  answer: AnswerSubmission,
): ResponseBlock | null {
  if (latest.attempt_id !== attemptId || latest.status !== "in_progress" ||
      !Number.isSafeInteger(latest.recovery_revision) || latest.recovery_revision !== expected + 1) return null;
  const saved = latest.questions.find((question) => question.id === questionId)?.response;
  // The resume endpoint omits null fields from its JSON response.
  if (saved?.is_submitted !== true || saved.question_version_id !== questionId ||
      (saved.text_response ?? null) !== (answer.text_response ?? null)) return null;
  // The API may return a different option order; compare without mutating either array.
  const actual = [...(saved.selected_option_ids ?? [])].sort();
  const requested = [...(answer.selected_option_ids ?? [])].sort();
  return actual.length === requested.length && actual.every((id, index) => id === requested[index])
    ? saved : null;
}

export function submissionFeedback(
  type: ExamQuestion["question_type"],
  feedback?: QuestionFeedback,
): FeedbackEntry {
  // An essay save is not a grade, even in an immediate-feedback exam.
  const released = type !== "essay" && feedback?.feedback_released === true;
  return {
    feedback_released: released,
    is_correct:
      released && typeof feedback?.is_correct === "boolean"
        ? feedback.is_correct
        : null,
    correct_option_ids: released ? (feedback?.correct_option_ids ?? []) : [],
    explanation: released ? (feedback?.explanation ?? null) : null,
  };
}
