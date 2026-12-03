import type { AdminQuestionBankItem, AdminQuestionDetail } from "@/types/admin-question-api.types";

type WorkflowQuestion = Pick<AdminQuestionBankItem, "publication_status" | "review_status"> &
  Partial<Pick<AdminQuestionBankItem, "changes_requested"> & Pick<AdminQuestionDetail, "review_note">>;

export type QuestionWorkflowStatus =
  | "Draft" | "Changes Requested" | "Submitted" | "In Review"
  | "Approved Draft" | "Published" | "Rejected" | "Inactive" | "Retired";

export function questionBankStatus(question: WorkflowQuestion): QuestionWorkflowStatus {
  if (question.publication_status === "retired") return "Retired";
  if (question.review_status === "rejected") return "Rejected";
  if (question.publication_status === "inactive") return "Inactive";
  if (question.publication_status === "active") return "Published";
  if (question.review_status === "submitted") return "Submitted";
  if (question.review_status === "in_review") return "In Review";
  if (question.review_status === "approved") return "Approved Draft";
  if (question.changes_requested || question.review_note?.trim()) return "Changes Requested";
  return "Draft";
}

// Review and publication are distinct: an approved question may be retired.
export function questionReviewLabel(question: WorkflowQuestion): string {
  switch (question.review_status) {
    case "pending":
      return questionBankStatus(question) === "Changes Requested" ? "Changes Requested" : "Not submitted";
    case "submitted": return "Submitted";
    case "in_review": return "In Review";
    case "approved": return "Approved";
    case "rejected": return "Rejected";
    case "review_queue": return "Review Queue";
  }
}

// Presentation only. The API remains responsible for authorization.
export function canEditBankQuestion(
  question: Pick<AdminQuestionBankItem, "publication_status" | "review_status" | "created_by_id">,
  role: string | null | undefined,
  userId: string | null,
): boolean {
  if (
    question.review_status === "rejected" ||
    question.publication_status === "inactive" ||
    question.publication_status === "retired"
  ) return false;
  if (question.publication_status === "active") return role === "administrator";
  return question.publication_status === "draft" && question.review_status === "pending" &&
    (role === "administrator" || (role === "contributor" && Boolean(userId) && question.created_by_id === userId));
}

export function questionStatusClasses(status: QuestionWorkflowStatus): string {
  switch (status) {
    case "Published": return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "Submitted":
    case "In Review":
    case "Changes Requested": return "border-brand-accent/40 bg-brand-accent-tint text-amber-950";
    case "Approved Draft": return "border-brand-secondary bg-brand-surface text-brand-primary";
    case "Rejected": return "border-red-200 bg-red-50 text-red-800";
    default: return "border-brand-border bg-brand-surface/70 text-brand-text/85";
  }
}
