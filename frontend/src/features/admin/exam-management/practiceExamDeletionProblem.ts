import { ApiError } from "@/lib/api-client";
import type { ActionProblem } from "@/lib/exam-management-utils";

/** Translate a failed deletion into safe, actionable feedback. */
export function practiceExamDeletionProblem(
  error: unknown,
  examId: string,
): { problem: ActionProblem; protectExam: boolean } {
  const detail = error instanceof ApiError ? error.detail : null;
  const code =
    error instanceof ApiError &&
    error.status === 409 &&
    detail &&
    typeof detail === "object" &&
    "code" in detail
      ? detail.code
      : null;

  let problem: ActionProblem;
  if (code === "PRACTICE_EXAM_HAS_ATTEMPTS") {
    problem = {
      area: "delete",
      examId: examId,
      title: "Exam cannot be deleted",
      message:
        "This exam has learner attempts. Keep it unpublished to protect existing answers and results.",
    };
  } else if (code === "PRACTICE_EXAM_PUBLISHED") {
    problem = {
      area: "delete",
      examId: examId,
      title: "Exam is published",
      message:
        "Refresh the exam list, then unpublish this exam before deleting it.",
      refreshList: true,
    };
  } else if (code === "PRACTICE_EXAM_CONFIGURATION_CONFLICT") {
    problem = {
      area: "delete",
      examId: examId,
      title: "This exam has changed",
      message:
        "Nothing was deleted. Refresh the exam list and review the latest configuration before confirming deletion again.",
      refreshList: true,
    };
  } else if (code === "PRACTICE_EXAM_DELETE_CONFLICT") {
    problem = {
      area: "delete",
      examId: examId,
      title: "Exam cannot be deleted",
      message:
        "This exam is linked to other records. Refresh the exam list and keep it unpublished if it has learner history.",
      refreshList: true,
    };
  } else if (error instanceof ApiError && error.status === 404) {
    problem = {
      area: "delete",
      examId: examId,
      title: "Exam not found",
      message:
        "It may have already been removed. Refresh the exam list to see the current records.",
      refreshList: true,
    };
  } else if (error instanceof ApiError && error.status === 403) {
    problem = {
      area: "delete",
      examId: examId,
      title: "Access denied",
      message: "Administrator access is required to delete practice exams.",
    };
  } else {
    problem = {
      area: "delete",
      examId: examId,
      title: "Could not confirm deletion",
      message:
        "Check your connection and refresh the exam list before trying again. The current record has been kept in the list until its status can be verified.",
      refreshList: true,
    };
  }

  return {
    problem,
    protectExam: code === "PRACTICE_EXAM_HAS_ATTEMPTS",
  };
}
