import type { AuditLogEvent } from "@/types/admin-audit-log.types";
import { activityContext } from "./audit-activity-context";
import { actionLabels } from "./audit-log-format";

export default function AuditLogActivity({ event }: { event: AuditLogEvent }) {
  const hasCurrentContext = event.target_type === "question" &&
    Boolean(event.question_certification_name || event.question_category_name);
  return (
    <div className="min-w-0 space-y-1 wrap-anywhere">
      <p className="text-sm font-semibold text-brand-text">{actionLabels[event.action]}</p>
      <p className="text-sm text-brand-text/80">{activityContext(event)}</p>
      {hasCurrentContext && <p className="text-xs text-brand-text/65">Current catalog</p>}
    </div>
  );
}
