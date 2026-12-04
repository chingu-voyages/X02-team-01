import { reviewUuidPattern } from "@/lib/exam-review";
import type { QuestionResult } from "@/types/exam-api.types";
import { reviewStatuses, type ReviewQuestion, type ReviewStatus } from "@/types/exam-review.types";

// A pinned question without a persisted grade has no score at all.
// Nulls are UI-only; they are never written back or included in aggregates.
type MissingGrade = Omit<QuestionResult, "status" | "points_earned" | "max_points"> & {
  status: "unavailable";
  points_earned: null;
  max_points: null;
};
export type BreakdownQuestion = (QuestionResult | MissingGrade) & { reviewStatus?: ReviewStatus };

export function resultReviewStatus(question: BreakdownQuestion): ReviewStatus {
  if (question.reviewStatus) return question.reviewStatus;
  if (question.status === "pending_manual_grading") return "pending_manual_grading";
  if (question.outcome === "unanswered") return "unanswered";
  if (question.status !== "graded") return "unavailable";
  switch (question.outcome) {
    case "correct":
    case "incorrect":
    case "manually_graded":
      return question.outcome;
    default:
      return "unavailable";
  }
}

export function buildQuestionBreakdown(
  results: QuestionResult[],
  attemptId: string | undefined,
  pinned: ReviewQuestion[] | null | undefined,
  questionCount: number | undefined,
): { questions: BreakdownQuestion[]; complete: boolean } {
  if (!attemptId || !reviewUuidPattern.test(attemptId)) {
    return { questions: results, complete: false };
  }
  const scoped = results.filter((question) => question.attempt_id === attemptId);
  // Historical records or a rolling deployment can lack pinned previews.
  // Retain recorded results, but never label the fallback as a complete list.
  if (!Array.isArray(pinned) || !pinned.length || pinned.length !== questionCount) {
    return { questions: scoped, complete: false };
  }
  const ids = new Set<string>();
  const positions = new Set<number>();
  for (const item of pinned) {
    if (!item || typeof item.question_version_id !== "string" ||
        !reviewUuidPattern.test(item.question_version_id) ||
        !Number.isSafeInteger(item.position) || item.position < 1 || item.position > pinned.length ||
        typeof item.preview !== "string" || !item.preview.trim() ||
        !reviewStatuses.includes(item.status) ||
        ids.has(item.question_version_id.toLowerCase()) || positions.has(item.position)) {
      return { questions: scoped, complete: false };
    }
    ids.add(item.question_version_id.toLowerCase());
    positions.add(item.position);
  }
  const byId = new Map<string, QuestionResult>();
  const duplicateIds = new Set<string>();
  for (const result of scoped) {
    if (byId.has(result.question_version_id)) duplicateIds.add(result.question_version_id);
    byId.set(result.question_version_id, result);
  }
  const questions: BreakdownQuestion[] = [...pinned].sort((a, b) => a.position - b.position).map((item) => {
    const result = byId.get(item.question_version_id);
    // Preserve a recorded grade only if it belongs to the pinned position
    // and is compatible with the authoritative review status.
    if (result && !duplicateIds.has(item.question_version_id) && result.position === item.position &&
        (resultReviewStatus(result) === item.status || (result.status === "unavailable" && item.status === "unanswered"))) {
      return { ...result, reviewStatus: item.status };
    }
    return {
      attempt_id: attemptId,
      question_version_id: item.question_version_id,
      position: item.position,
      question_text: item.preview,
      response_type: "unknown",
      outcome: item.status === "unanswered" ? "unanswered" : "ungraded",
      status: "unavailable",
      points_earned: null,
      max_points: null,
      feedback: null,
      learner_response: null,
      // If a supposedly graded row is missing/inconsistent, never display a
      // false score or a contradictory grade label. The detail route remains.
      reviewStatus: item.status === "unanswered" ? "unanswered" : "unavailable",
    };
  });
  return { questions, complete: true };
}
