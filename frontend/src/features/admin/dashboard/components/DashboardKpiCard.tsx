import type { LucideIcon } from "lucide-react";
import { AlertCircle, Info } from "lucide-react";

export type KpiScopeVariant = "neutral" | "accent";

interface DashboardKpiCardProps {
  label: string;
  value: number | null;
  badgeText: string;
  badgeVariant?: KpiScopeVariant;
  subtitle: string;
  tooltip: string;
  icon: LucideIcon;
  isUnavailable?: boolean;
  onRetry?: () => void;
}

export default function DashboardKpiCard({
  label,
  value,
  badgeText,
  badgeVariant = "neutral",
  subtitle,
  tooltip,
  icon: Icon,
  isUnavailable = false,
  onRetry,
}: DashboardKpiCardProps) {
  const showUnavailable = isUnavailable || value === null;

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-brand-border bg-white p-3.5 shadow-2xs sm:p-5">
      <div>
        {/* Header row: icon, title, info trigger */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 sm:items-center sm:gap-2.5">
            <span
              aria-hidden="true"
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-surface text-brand-primary sm:size-8"
            >
              <Icon className="size-3.5 sm:size-4" />
            </span>
            <h3 className="text-xs font-semibold leading-snug text-brand-text sm:text-sm">
              {label}
            </h3>
          </div>

          <span
            title={tooltip}
            aria-label={tooltip}
            className="shrink-0 text-brand-text/45 transition-colors hover:text-brand-text/75"
          >
            <Info aria-hidden="true" className="size-3.5 sm:size-4" />
          </span>
        </div>

        {/* Metric value */}
        <p className="mt-3 text-2xl font-bold tracking-tight tabular-nums text-brand-text sm:mt-4 sm:text-3xl">
          {showUnavailable ? "—" : value.toLocaleString("en-US")}
        </p>
      </div>

      {/* Footer state: either Unavailable + Retry or stacked scope badge + sub-label */}
      <div className="mt-3 sm:mt-4">
        {showUnavailable ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">
              <AlertCircle aria-hidden="true" className="size-3" />
              <span>Unavailable</span>
            </span>

            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="cursor-pointer text-xs font-semibold text-brand-primary hover:underline"
              >
                Retry
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-start gap-1.5">
            <span
              className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                badgeVariant === "accent"
                  ? "bg-brand-surface text-brand-primary"
                  : "border border-brand-border bg-white text-brand-text/75"
              }`}
            >
              {badgeText}
            </span>
            <span className="text-[11px] leading-tight text-brand-text/65 sm:text-xs">
              {subtitle}
            </span>
          </div>
        )}
      </div>
    </article>
  );
}
