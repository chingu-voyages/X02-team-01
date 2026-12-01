import { CheckCircle2, ClipboardList, UserCheck, Users } from "lucide-react";
import type { DashboardOverview } from "@/features/admin/shared/api/admin-dashboard-api";
import DashboardKpiCard from "./DashboardKpiCard";

interface PlatformOverviewGridProps {
  overview: DashboardOverview | null;
  periodScopeLabel: string;
  isUnavailable: boolean;
  onRetry: () => void;
}

export default function PlatformOverviewGrid({
  overview,
  periodScopeLabel,
  isUnavailable,
  onRetry,
}: PlatformOverviewGridProps) {
  const submittedCount = overview?.review_breakdown.submitted ?? 0;
  const inReviewCount = overview?.review_breakdown.in_review ?? 0;

  return (
    <section aria-labelledby="platform-overview-heading" className="space-y-3">
      <div>
        <h2
          id="platform-overview-heading"
          className="text-base font-bold text-brand-text sm:text-lg"
        >
          Platform Overview
        </h2>
        <p className="text-xs text-brand-text/65 sm:text-sm">
          Current snapshots and filtered activity
        </p>
      </div>

      {/* 2x2 grid on mobile and tablet; 4 columns on desktop */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <DashboardKpiCard
          label="Registered Learners"
          value={overview?.registered_learners ?? null}
          badgeText="All time"
          badgeVariant="neutral"
          subtitle="Learners and Contributors"
          tooltip="Current snapshot of all Learner and Contributor accounts"
          icon={Users}
          isUnavailable={isUnavailable}
          onRetry={onRetry}
        />

        <DashboardKpiCard
          label="Pending Question Reviews"
          value={overview?.pending_question_reviews ?? null}
          badgeText="Current"
          badgeVariant="neutral"
          subtitle={`${submittedCount} Submitted · ${inReviewCount} In Review`}
          tooltip="Current snapshot of questions awaiting review"
          icon={ClipboardList}
          isUnavailable={isUnavailable}
          onRetry={onRetry}
        />

        <DashboardKpiCard
          label="Completed Attempts"
          value={overview?.completed_attempts ?? null}
          badgeText="Selected period"
          badgeVariant="accent"
          subtitle={periodScopeLabel}
          tooltip="Finalized practice exam attempts in the selected period"
          icon={CheckCircle2}
          isUnavailable={isUnavailable}
          onRetry={onRetry}
        />

        <DashboardKpiCard
          label="Participating Learners"
          value={overview?.participating_learners ?? null}
          badgeText="Selected period"
          badgeVariant="accent"
          subtitle={periodScopeLabel}
          tooltip="Unique learners with completed attempts in the selected period"
          icon={UserCheck}
          isUnavailable={isUnavailable}
          onRetry={onRetry}
        />
      </div>
    </section>
  );
}
