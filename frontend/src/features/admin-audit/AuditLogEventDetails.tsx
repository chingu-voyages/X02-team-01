"use client";

import { useId, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { AuditLogEvent } from "@/types/admin-audit-log.types";
import { questionTypeLabel } from "./audit-activity-context";
import { outcomeLabel, targetTypeLabel } from "./audit-log-format";
import { auditCompactSecondary } from "./audit-log-ui";

interface Props {
  event: AuditLogEvent;
  onFilterActor: (id: string) => void;
}

function Reference({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-xs font-semibold text-brand-text/75">{label}</dt>
      <dd className="text-xs text-brand-text wrap-anywhere">
        {value ? <code className="select-all break-all">{value}</code> : "Unavailable"}
      </dd>
    </div>
  );
}

/** No extra request or cached event: details always render from the current row. */
export default function AuditLogEventDetails({ event, onFilterActor }: Props) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const Icon = expanded ? ChevronUp : ChevronDown;
  const type = questionTypeLabel(event.question_current_type);
  return (
    <div className="min-w-0 space-y-2">
      <button type="button" className={auditCompactSecondary}
        aria-expanded={expanded} aria-controls={detailsId}
        onClick={() => setExpanded((previous) => !previous)}>
        {expanded ? "Hide details" : "View details"}
        <Icon aria-hidden="true" className="size-4" />
      </button>
      <div id={detailsId} hidden={!expanded}>
        {expanded && (
          <div className="min-w-0 space-y-3 rounded-xl border border-brand-border bg-brand-surface/50 p-3 text-sm wrap-anywhere">
            <p className="font-semibold text-brand-text">Event details</p>
            {event.target_type === "question" && type && (
              <p className="text-xs text-brand-text/80">Current question type: {type}</p>
            )}
            <p className="text-xs text-brand-text/80">Result: {outcomeLabel(event)}</p>
            <dl className="min-w-0 space-y-3 border-t border-brand-border pt-3">
              <Reference label="Actor ID" value={event.actor_id} />
              <Reference label={`${targetTypeLabel(event.target_type)} ID`} value={event.target_id} />
              <Reference label="Event ID" value={event.id} />
            </dl>
            {event.actor_id && (
              <button type="button" className={auditCompactSecondary}
                onClick={() => { if (event.actor_id) onFilterActor(event.actor_id); }}>
                Filter by this actor
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
