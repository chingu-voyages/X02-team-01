import { ApiError } from "@/lib/api-client";
import type { AdminQuestionDetail } from "@/types/admin-question-api.types";
import { canEditBankQuestion, questionBankStatus } from "@/lib/question-workflow";

export type Role = "learner" | "contributor" | "administrator" | null;
export type Action = "submit" | "start" | "publish" | "changes" | "reject" | "retire";

export type Problem = { message: string; refresh: boolean; reason?: boolean };

export function describeProblem(error: unknown, action: Action): Problem {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return {
        message:
          "You no longer have permission to perform this action. Reload the question to check its current state.",
        refresh: true,
      };
    }
    if (error.status === 404 || error.status === 409) {
      return {
        message:
          "The question is no longer available in this state. Reload its details before trying again.",
        refresh: true,
      };
    }
    if (error.status === 422 && (action === "changes" || action === "reject")) {
      return {
        message:
          "Enter a valid review reason of no more than 2,000 characters.",
        refresh: false,
        reason: true,
      };
    }
    if (error.status === 422) {
      return {
        message:
          "The question could not be validated. Check its details before trying again.",
        refresh: true,
      };
    }
  }
  return {
    message:
      "We could not confirm the action. Reload the question to check whether it succeeded before trying again.",
    refresh: true,
  };
}

/** Presentation policy only; backend authorization remains authoritative. */
export function getReviewActionState(
  question: AdminQuestionDetail,
  role: Role,
  userId: string | null,
) {
  const admin = role === "administrator";
  const owner =
    role === "contributor" &&
    Boolean(userId) &&
    userId === question.created_by_id;
  const rejected =
    question.review_status === "rejected" ||
    question.publication_status === "inactive";
  const retired = question.publication_status === "retired";
  const published = question.publication_status === "active";
  const draft =
    !rejected &&
    question.publication_status === "draft" &&
    question.review_status === "pending";
  const submitted =
    !rejected &&
    question.publication_status === "draft" &&
    question.review_status === "submitted";
  const reviewing =
    !rejected &&
    question.publication_status === "draft" &&
    question.review_status === "in_review";
  const canEdit = canEditBankQuestion(question, role, userId);
  const changesRequested = questionBankStatus(question) === "Changes Requested";
  const canResubmitAdminDraft =
    admin && changesRequested && Boolean(userId) && userId === question.created_by_id;

  const available: Action[] = [];
  if (!rejected && !retired) {
    if ((owner && draft) || canResubmitAdminDraft) available.push("submit");
    if (admin && submitted) available.push("start", "reject");
    if (admin && ((draft && !changesRequested) || reviewing)) available.push("publish");
    if (admin && reviewing) available.push("changes", "reject");
    if (admin && published) available.push("retire");
  }

  const guidance = retired
    ? "Retired — excluded from future practice exams. Historical attempts are preserved."
    : rejected
      ? "Rejected / inactive — retained as a read-only record. This version cannot be published."
      : published
        ? "Published — this version is available for eligible future exams."
        : submitted
          ? admin
            ? "Submitted — start review to approve or request changes, or reject with a reason."
            : "Submitted — waiting for an administrator to start review."
          : reviewing
            ? admin
              ? "In Review — approve and publish, request changes, or reject with a reason."
              : "In Review — an administrator is reviewing your submission."
            : draft
              ? changesRequested
                ? admin && !canResubmitAdminDraft
                  ? "Changes requested — wait for resubmission before publishing."
                  : "Changes requested — review the feedback before editing or resubmitting."
                : admin
                  ? "Draft — check the question and publish it when ready."
                  : "Draft — save your changes, then submit for administrator review."
              : "This version has no available workflow actions in its current state.";

  return { rejected, published, canEdit, available, guidance };
}
