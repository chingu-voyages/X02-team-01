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

const cell = "px-4 py-4 align-top text-sm text-brand-text wrap-anywhere";

export default function AuditLogTable({ events, onFilterActor }: Props) {
  return (
    <div className="hidden min-w-0 overflow-hidden rounded-2xl border border-brand-border bg-white shadow-2xs xl:block">
      <table className="w-full table-fixed text-left">
        <caption className="sr-only">Account and question activity, newest first</caption>
        <thead className="bg-brand-surface text-xs font-bold uppercase tracking-wide text-brand-text/75">
          <tr>
            <th scope="col" className="w-[19%] px-4 py-3">When (UTC)</th>
            <th scope="col" className="w-[28%] px-4 py-3">Actor</th>
            <th scope="col" className="w-[35%] px-4 py-3">Activity</th>
            <th scope="col" className="w-[18%] px-4 py-3">Outcome</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-brand-border">
          {events.map((event) => (
            <tr key={event.id} className="hover:bg-brand-surface/50">
              <td className={cell}>
                <time dateTime={event.occurred_at}>{formatAuditTime(event.occurred_at)}</time>
              </td>
              <td className={cell}>
                <AuditLogIdentity id={event.actor_id} displayName={event.actor_name} currentRole={event.actor_current_role} />
              </td>
              <td className={cell}>
                <div className="min-w-0 space-y-2">
                  <AuditLogActivity event={event} />
                  <AuditLogEventDetails event={event} onFilterActor={onFilterActor} />
                </div>
              </td>
              <td className={cell}><AuditLogOutcome event={event} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
