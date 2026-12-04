import type { AuditLogEvent } from "@/types/admin-audit-log.types";
import { outcomeLabel } from "./audit-log-format";

export default function AuditLogOutcome({ event }: { event: AuditLogEvent }) {
  const tone = event.outcome === "failure"
    ? "bg-red-50 text-red-800"
    : event.result_code === "unchanged"
      ? "bg-brand-surface text-brand-text"
      : "bg-emerald-50 text-emerald-800";
  return (
    <span className={`inline-flex max-w-full items-center rounded-full px-2.5 py-1 text-xs font-semibold wrap-anywhere ${tone}`}>
      {outcomeLabel(event)}
    </span>
  );
}
