"use client";

import { useState } from "react";
import { shortAuditId } from "./audit-log-format";

type Props = {
  id: string | null;
  label: string;
};

/** Reusable actor/target presentation; complete IDs require a deliberate reveal. */
export default function AuditLogIdentity({ id, label }: Props) {
  const [expanded, setExpanded] = useState(false);
  if (!id) return <span className="text-brand-text/65">{label} · Unknown</span>;

  return (
    <span className="flex min-w-0 flex-col items-start gap-1">
      <span>{label} · {shortAuditId(id)}</span>
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
        className="rounded text-xs font-semibold text-brand-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary">
        {expanded ? `Hide ${label.toLowerCase()} ID` : `Show ${label.toLowerCase()} ID`}
      </button>
      {expanded && <code className="max-w-full select-all break-all rounded-lg bg-brand-surface px-2 py-1 text-xs font-normal text-brand-text">{id}</code>}
    </span>
  );
}
