import type { AuditLogEvent } from "@/types/admin-audit-log.types";
import AuditLogIdentity from "./AuditLogIdentity";
import { actionLabels, formatAuditTime, outcomeLabel, targetTypeLabel } from "./audit-log-format";

type Props = { events: AuditLogEvent[] };

const cell = "px-4 py-3.5 align-top text-sm text-brand-text";

/** Desktop representation of the same server-sorted events used by mobile. */
export default function AuditLogTable({ events }: Props) {
  return (
    <div className="hidden min-w-0 overflow-hidden rounded-2xl border border-brand-border bg-white shadow-2xs md:block">
      <table className="w-full table-fixed text-left">
        <caption className="sr-only">Administrator actions, newest first</caption>
        <thead className="bg-brand-surface text-xs font-bold uppercase tracking-wide text-brand-text/75">
          <tr>
            <th scope="col" className="w-[21%] px-4 py-3">When (UTC)</th>
            <th scope="col" className="w-[20%] px-4 py-3">Administrator</th>
            <th scope="col" className="w-[21%] px-4 py-3">Action</th>
            <th scope="col" className="w-[20%] px-4 py-3">Item</th>
            <th scope="col" className="w-[18%] px-4 py-3">Outcome</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-brand-border">
          {events.map((event) => (
            <tr key={event.id} className="hover:bg-brand-surface/50">
              <td className={cell}><time dateTime={event.occurred_at}>{formatAuditTime(event.occurred_at)}</time></td>
              <td className={cell}><AuditLogIdentity id={event.actor_id} label="Administrator" /></td>
              <td className={`${cell} font-semibold`}>{actionLabels[event.action]}</td>
              <td className={cell}>
                <AuditLogIdentity id={event.target_id}
                  label={targetTypeLabel(event.target_type)} />
              </td>
              <td className={cell}>
                <span className={`inline-flex max-w-full items-center rounded-full px-2.5 py-1 text-xs font-semibold ${event.outcome === "failure" ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`}>
                  {outcomeLabel(event)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
