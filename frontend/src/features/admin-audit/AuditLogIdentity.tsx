"use client";

import { useState } from "react";
import { shortAuditId } from "./audit-log-format";

type Props = {
  id: string | null;
  label: string;
  displayName?: string | null;
  onFilterActor?: (id: string) => void;
};

/** Prefer readable current account names; retain the stable ID for investigations. */
export default function AuditLogIdentity({ id, label, displayName, onFilterActor }: Props) {
  const [expanded, setExpanded] = useState(false);
  if (!id) return <span className="text-brand-text/65">{label} · Unknown</span>;

  return (
    <span className="flex min-w-0 flex-col items-start gap-1.5">
      <span className="max-w-full break-words">
        {displayName ? <span className="font-semibold">{displayName}</span> : `${label} · ${shortAuditId(id)}`}
      </span>
      <span className="flex max-w-full flex-wrap gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((previous) => !previous)}
          className="inline-flex min-h-11 items-center rounded-lg px-2.5 text-xs font-semibold text-brand-primary underline-offset-2 hover:bg-brand-surface hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
        >
          {expanded ? `Hide ${label.toLowerCase()} ID` : `Show ${label.toLowerCase()} ID`}
        </button>
        {onFilterActor && (
          <button
            type="button"
            onClick={() => onFilterActor(id)}
            className="inline-flex min-h-11 items-center rounded-lg border border-brand-border px-2.5 text-xs font-semibold text-brand-primary hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            Filter by this actor
          </button>
        )}
      </span>
      {expanded && (
        <code className="max-w-full select-all break-all rounded-lg bg-brand-surface px-2 py-1.5 text-xs font-normal text-brand-text">
          {id}
        </code>
      )}
    </span>
  );
}
