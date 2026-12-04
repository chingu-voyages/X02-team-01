import type { AuditLogFiltersValue } from "@/types/admin-audit-log.types";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validateAuditFilters(value: AuditLogFiltersValue): string | null {
  if (value.date_from && !validDate(value.date_from)) return "Enter a valid start date.";
  if (value.date_to && !validDate(value.date_to)) return "Enter a valid end date.";
  if (value.date_from && value.date_to && value.date_from > value.date_to) {
    return "Start date must be on or before end date.";
  }
  if (value.actor_search.trim().length > 255) {
    return "Actor search must be 255 characters or fewer.";
  }
  if (value.actor_id.trim() && !uuid.test(value.actor_id.trim())) {
    return "Enter the administrator's full ID (UUID).";
  }
  return null;
}

export function normalizeAuditFilters(value: AuditLogFiltersValue): AuditLogFiltersValue {
  const search = value.actor_search.trim();
  // A pasted full UUID remains an exact, stable reference search.
  if (uuid.test(search)) return { ...value, actor_id: search, actor_search: "" };
  return { ...value, actor_id: value.actor_id.trim(), actor_search: search };
}
