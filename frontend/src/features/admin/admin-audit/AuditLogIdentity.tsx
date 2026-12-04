import { actorInitials, currentRoleLabel } from "./audit-activity-context";

interface Props {
  id: string | null;
  displayName?: string | null;
  currentRole?: string | null;
}

/** Presentation only. Stable identifiers live in the event details. */
export default function AuditLogIdentity({ id, displayName, currentRole }: Props) {
  const name = id ? displayName?.trim() : null;
  const role = id ? currentRoleLabel(currentRole) : null;
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-secondary text-xs font-bold text-brand-primary-dark">
        {actorInitials(name)}
      </span>
      <div className="min-w-0 space-y-0.5 wrap-anywhere">
        <p className="font-semibold text-brand-text">{name || (id ? "Account unavailable" : "Unknown actor")}</p>
        {role && <p className="text-xs text-brand-text/70">Current role: {role}</p>}
      </div>
    </div>
  );
}
