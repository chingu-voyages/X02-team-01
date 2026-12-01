import type { AuditLogEvent } from "@/types/admin-audit-log.types";
import AuditLogIdentity from "./AuditLogIdentity";
import { actionLabels, formatAuditTime, outcomeLabel, targetTypeLabel } from "./audit-log-format";

type Props = {
  events: AuditLogEvent[];
  onFilterActor: (id: string) => void;
};

/** Cards remain readable at 320px and until the console has room for a table. */
export default function AuditLogMobileCards({ events, onFilterActor }: Props) {
  return (
    <ol aria-label="Account and question activity, newest first" className="space-y-3 xl:hidden">
      {events.map((event) => (
        <li key={event.id} className="min-w-0 space-y-3 rounded-2xl border border-brand-border bg-white p-4 shadow-2xs">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-brand-text">{actionLabels[event.action]}</p>
              <time className="mt-1 block text-xs text-brand-text/70" dateTime={event.occurred_at}>
                {formatAuditTime(event.occurred_at)}
              </time>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${event.outcome === "failure" ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`}>
              {outcomeLabel(event)}
            </span>
          </div>
          <dl className="grid min-w-0 gap-3 border-t border-brand-border pt-3 text-sm sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="mb-1 text-xs font-semibold text-brand-text/65">Actor</dt>
              <dd><AuditLogIdentity id={event.actor_id} label="Actor" displayName={event.actor_name} onFilterActor={onFilterActor} /></dd>
            </div>
            <div className="min-w-0">
              <dt className="mb-1 text-xs font-semibold text-brand-text/65">Item</dt>
              <dd><AuditLogIdentity id={event.target_id} label={targetTypeLabel(event.target_type)} displayName={event.target_type === "account" ? event.target_account_name : null} /></dd>
            </div>
          </dl>
        </li>
      ))}
    </ol>
  );
}
