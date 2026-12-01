import type { AuditLogEvent } from "@/types/admin-audit-log.types";

export function actorInitials(name?: string | null): string {
  const parts = name?.trim().split(/\s+/u).filter(Boolean) ?? [];
  if (!parts.length) return "?";
  const first = Array.from(parts[0])[0];
  const last = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] : "";
  return Array.from(`${first}${last}`.toLocaleUpperCase()).slice(0, 2).join("");
}

export function currentRoleLabel(role?: string | null): string | null {
  if (role === "administrator") return "Administrator";
  if (role === "contributor") return "Contributor";
  if (role === "learner") return "Learner";
  return null;
}

export function questionTypeLabel(type?: string | null): string | null {
  if (type === "multiple_choice") return "Multiple choice";
  if (type === "short_answer") return "Short answer";
  if (type === "essay") return "Essay";
  return null;
}

export function activityContext(event: AuditLogEvent): string {
  if (event.target_type === "account") {
    return event.target_account_name?.trim() ? `Account: ${event.target_account_name}` : "Account · Details unavailable";
  }
  if (event.target_type === "import_batch") return "Question import batch";
  const labels = [event.question_certification_name, event.question_category_name].filter(Boolean);
  return labels.length ? labels.join(" · ") : "Question · Context unavailable";
}
