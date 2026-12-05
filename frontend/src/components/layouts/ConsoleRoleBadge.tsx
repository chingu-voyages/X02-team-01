"use client";

import { GraduationCap, PenTool, Shield, type LucideIcon } from "lucide-react";
import type { UserRole } from "@/features/auth/AuthProvider";

interface ConsoleRoleBadgeProps {
  role: UserRole | null;
  compact?: boolean;
}

const roleBadgeConfig: Record<
  UserRole,
  {
    label: string;
    icon: LucideIcon;
    className: string;
  }
> = {
  administrator: {
    label: "ADMIN CONSOLE",
    icon: Shield,
    className:
      "border-brand-accent bg-brand-accent font-bold text-brand-text shadow-2xs",
  },
  contributor: {
    label: "CONTRIBUTOR CONSOLE",
    icon: PenTool,
    className:
      "border-brand-secondary/70 bg-brand-secondary/15 font-semibold text-brand-secondary",
  },
  learner: {
    label: "LEARNER CONSOLE",
    icon: GraduationCap,
    className: "border-white/20 bg-white/10 font-semibold text-white/85",
  },
};

export default function ConsoleRoleBadge({
  role,
  compact = false,
}: ConsoleRoleBadgeProps) {
  const config = roleBadgeConfig[role ?? "learner"];
  const Icon = config.icon;

  return (
    <span
      data-role-badge={role ?? "learner"}
      className={`inline-flex w-fit max-w-full items-center gap-1.5 rounded-full border uppercase tracking-[0.12em] ${
        compact
          ? "mt-1.5 px-2.5 py-0.5 text-[9px] leading-tight"
          : "mt-3 px-3 py-1 text-[11px] leading-tight"
      } ${config.className}`}
    >
      <Icon
        aria-hidden="true"
        className={compact ? "size-3 shrink-0" : "size-3.5 shrink-0"}
      />
      <span className="truncate">{config.label}</span>
    </span>
  );
}
