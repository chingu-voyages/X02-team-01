"use client";

import type { UserRole } from "@/features/auth/AuthProvider";

interface ConsoleRoleBadgeProps {
  role: UserRole | null;
  compact?: boolean;
}

const roleLabels: Record<UserRole, string> = {
  administrator: "ADMIN CONSOLE",
  contributor: "CONTRIBUTOR CONSOLE",
  learner: "LEARNER CONSOLE",
};

export default function ConsoleRoleBadge({
  role,
  compact = false,
}: ConsoleRoleBadgeProps) {
  const resolvedRole = role ?? "learner";

  return (
    <span
      data-role-badge={resolvedRole}
      className={`inline-flex w-fit max-w-full items-center rounded-full border border-brand-accent bg-brand-accent font-bold uppercase tracking-[0.12em] text-brand-text shadow-2xs ${
        compact
          ? "mt-1.5 px-2.5 py-0.5 text-[9px] leading-tight"
          : "mt-3 px-3 py-1 text-[11px] leading-tight"
      }`}
    >
      <span className="truncate">{roleLabels[resolvedRole]}</span>
    </span>
  );
}
