import type { AuditAction, AuditLogEvent, AuditResultCode, AuditTargetType } from "@/types/admin-audit-log.types";

/** Display strings live here so table, mobile cards and filters never diverge. */
export const actionLabels: Record<AuditAction, string> = {
  "account.role_changed": "Account role changed",
  "question.created": "Question created",
  "question.edited": "Question edited",
  "question.submitted": "Question submitted",
  "question.review_started": "Question review started",
  "question.approved": "Question approved",
  "question.rejected": "Question rejected",
  "question.published": "Question published",
  "question.retired": "Question retired",
  "question_import.committed": "Question import committed",
  "question_import.published": "Question import published",
};

const targetLabels: Record<AuditTargetType, string> = {
  account: "Account",
  question: "Question",
  import_batch: "Import batch",
};

const resultLabels: Record<AuditResultCode, string> = {
  completed: "Completed",
  unchanged: "No change",
  unauthenticated: "Not signed in",
  forbidden: "Access denied",
  validation_failed: "Invalid request",
  not_found: "Not found",
  conflict: "Action unavailable",
  operation_failed: "Operation failed",
};

const utcFormatter = new Intl.DateTimeFormat("en-US", {
  year: "numeric", month: "short", day: "numeric",
  hour: "numeric", minute: "2-digit", timeZone: "UTC", timeZoneName: "short",
});

export function formatAuditTime(value: string): string {
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? "Unknown date" : utcFormatter.format(time);
}

/** IDs are references, not authentication tokens. Never show raw request payloads. */
export function shortAuditId(value: string | null): string {
  return value ? `${value.slice(0, 8)}…` : "Unknown";
}

export function targetTypeLabel(type: AuditTargetType): string {
  return targetLabels[type];
}

export function targetLabel(event: AuditLogEvent): string {
  return `${targetTypeLabel(event.target_type)} · ${shortAuditId(event.target_id)}`;
}

export function outcomeLabel(event: AuditLogEvent): string {
  if (event.outcome === "failure") return `Failed · ${resultLabels[event.result_code]}`;
  return event.result_code === "unchanged" ? "Succeeded · No change" : "Succeeded";
}

