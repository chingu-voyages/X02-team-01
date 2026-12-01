import type { AuditLogEvent } from "@/types/admin-audit-log.types";
import AuditLogActivity from "./AuditLogActivity";
import AuditLogEventDetails from "./AuditLogEventDetails";
import AuditLogIdentity from "./AuditLogIdentity";
import AuditLogOutcome from "./AuditLogOutcome";
import { formatAuditTime } from "./audit-log-format";

interface Props {
  events: AuditLogEvent[];
  onFilterActor: (id: string) => void;
}

export default function AuditLogMobileCards({ events, onFilterActor }: Props) {
  return (
    <ol aria-label="Account and question activity, newest first" className="space-y-3 xl:hidden">
      {events.map((event) => (
        <li key={event.id} className="min-w-0 space-y-3 rounded-2xl border border-brand-border bg-white p-4 text-sm shadow-2xs">
          <div className="min-w-0 space-y-2">
            <AuditLogIdentity id={event.actor_id} displayName={event.actor_name} currentRole={event.actor_current_role} />
            <time className="block text-xs text-brand-text/70" dateTime={event.occurred_at}>
              {formatAuditTime(event.occurred_at)}
            </time>
          </div>
          <div className="min-w-0 space-y-3 border-t border-brand-border pt-3">
            <AuditLogActivity event={event} />
            <AuditLogOutcome event={event} />
            <AuditLogEventDetails event={event} onFilterActor={onFilterActor} />
          </div>
        </li>
      ))}
    </ol>
  );
}
