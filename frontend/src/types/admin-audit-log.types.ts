/** Contracts mirror backend/app/schemas/audit_log.py (JHEP-111). */
export const auditActions = [
  "account.role_changed",
  "question.created",
  "question.edited",
  "question.submitted",
  "question.review_started",
  "question.approved",
  "question.rejected",
  "question.published",
  "question.retired",
  "question_import.committed",
  "question_import.published",
] as const;

export type AuditAction = (typeof auditActions)[number];
export type AuditOutcome = "success" | "failure";
export type AuditTargetType = "account" | "question" | "import_batch";
export type AuditResultCode =
  | "completed"
  | "unchanged"
  | "unauthenticated"
  | "forbidden"
  | "validation_failed"
  | "not_found"
  | "conflict"
  | "operation_failed";

export interface AuditLogEvent {
  id: string;
  occurred_at: string;
  action: AuditAction;
  actor_id: string | null;
  /** Current account labels; absent on older API deployments. */
  actor_name?: string | null;
  target_account_name?: string | null;
  // Read-side context is current, not a historical snapshot.
  actor_current_role?: string | null;
  question_certification_name?: string | null;
  question_category_name?: string | null;
  question_current_type?: string | null;
  target_type: AuditTargetType;
  target_id: string | null;
  outcome: AuditOutcome;
  result_code: AuditResultCode;
}

export interface AuditLogPage {
  items: AuditLogEvent[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
}

export interface AuditLogFiltersValue {
  date_from: string;
  date_to: string;
  action: AuditAction | "";
  actor_id: string;
  actor_search: string;
  outcome: AuditOutcome | "";
}

export type AppliedAuditFilters = AuditLogFiltersValue;

export const emptyAuditFilters: AuditLogFiltersValue = {
  date_from: "",
  date_to: "",
  action: "",
  actor_id: "",
  actor_search: "",
  outcome: "",
};
