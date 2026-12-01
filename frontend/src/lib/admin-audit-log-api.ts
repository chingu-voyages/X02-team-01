import { apiRequest } from "@/lib/api-client";
import type { AppliedAuditFilters, AuditLogPage } from "@/types/admin-audit-log.types";

export const auditPageSize = 25;

/** Use the existing same-origin API proxy. No client-side audit writes exist. */
export async function getAdminAuditLog(
  token: string,
  filters: AppliedAuditFilters,
  offset = 0,
  signal?: AbortSignal,
): Promise<AuditLogPage> {
  const query = new URLSearchParams({
    limit: String(auditPageSize),
    offset: String(offset),
  });
  for (const key of ["date_from", "date_to", "action", "actor_id", "actor_search", "outcome"] as const) {
    const value = filters[key].trim();
    if (value) query.set(key, value);
  }
  return apiRequest<AuditLogPage>(`/admin/audit-logs?${query.toString()}`, token, {
    method: "GET",
    signal,
  });
}
