"use client";

import { useMemo, useState } from "react";
import { AlertCircle } from "lucide-react";
import PageHeader from "@/shared/components/layouts/PageHeader";
import { useDemoSession } from "@/features/auth/AuthProvider";
import { useScopedReport } from "../../shared/hooks/useScopedReport";
import {
  type DashboardFilters,
  type DashboardPeriod,
  getDashboardOverview,
} from "@/features/admin/shared/api/admin-dashboard-api";
import ActivityFilterControls from "../components/ActivityFilterControls";
import AdminAccessDenied from "../../shared/components/AdminAccessDenied";
import CompletedAttemptsCard from "../components/CompletedAttemptsCard";
import PendingReviewsCard from "../components/PendingReviewsCard";
import PlatformOverviewGrid from "../components/PlatformOverviewGrid";
import QuickActionsSection from "../components/QuickActionsSection";

const utcDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function formatUtcRange(
  period: DashboardPeriod,
  fromDate: string,
  toDate: string,
  referenceIso?: string,
): string {
  if (period === "all") {
    return "All time · UTC";
  }

  if (period === "custom") {
    if (fromDate && toDate) {
      const start = utcDateFormatter.format(new Date(`${fromDate}T00:00:00Z`));
      const end = utcDateFormatter.format(new Date(`${toDate}T00:00:00Z`));
      return `${start} – ${end} (UTC)`;
    }
    return "Custom range · UTC";
  }

  const days = Number(period);
  const end = referenceIso ? new Date(referenceIso) : new Date();
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - (days - 1));

  return `${utcDateFormatter.format(start)} – ${utcDateFormatter.format(end)} (UTC)`;
}

export default function AdminDashboardScreen() {
  const { token, ready, handleError } = useDemoSession();
  if (!ready || !token) {
    return (
      <p role="status" className="text-sm text-brand-text/70">
        Checking session...
      </p>
    );
  }
  return <DashboardReport key={token} token={token} handleError={handleError} />;
}

function DashboardReport({ token, handleError }: {
  token: string;
  handleError: ReturnType<typeof useDemoSession>["handleError"];
}) {
  const [period, setPeriod] = useState<DashboardPeriod>("30");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [examFilter, setExamFilter] = useState("");

  const filtersIncomplete =
    period === "custom" &&
    (!(fromDate && toDate) || Boolean(fromDate && toDate && toDate < fromDate));

  const filters = useMemo<DashboardFilters>(() => ({
    period,
    from: fromDate || undefined,
    to: toDate || undefined,
    exam_id: examFilter || undefined,
  }), [period, fromDate, toDate, examFilter]);
  const { status, data: overview, error: loadError, previous, retry: handleRetry } =
    useScopedReport({
      token, filters, enabled: !filtersIncomplete,
      fetchReport: getDashboardOverview,
      onUnauthorized: handleError,
      fallbackError: "We couldn't load dashboard data.",
    });
  const showFigures = status === "ready" || status === "error";

  if (status === "forbidden") {
    return <AdminAccessDenied />;
  }

  const isUnavailable = status === "error";
  const examOptions = previous?.data.attempts_by_exam ?? [];
  const selectedExam = examOptions.find((row) => row.exam_id === examFilter);
  const examLabel = selectedExam?.title ?? (examFilter ? "Selected exam" : "All exams");
  const dateRangeLabel = formatUtcRange(
    period,
    fromDate,
    toDate,
    overview?.generated_at,
  );
  const periodScopeLabel = `${dateRangeLabel} · ${examLabel}`;

  return (
    <section className="mx-auto max-w-6xl space-y-7">
      <PageHeader
        stepLabel="Admin Console · Overview"
        title="Dashboard Overview"
        subtitle="Monitor activity and manage your practice exams"
      />

      {isUnavailable && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3.5 text-xs text-red-900 sm:text-sm"
        >
          <AlertCircle
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-red-600"
          />
          <div>
            <p className="font-bold">
              {loadError ?? "We couldn't load dashboard data"}
            </p>
            <p className="mt-0.5 text-red-800/90">
              Figures are hidden rather than shown as zero, so nothing on this
              page is misleading. Check your connection and try again.
            </p>
          </div>
        </div>
      )}

      {status === "loading" && !previous ? (
        <p role="status" className="py-8 text-sm text-brand-text/70">
          Loading dashboard data...
        </p>
      ) : (
        <>
          {showFigures && (
            <PlatformOverviewGrid
              overview={overview}
              periodScopeLabel={periodScopeLabel}
              isUnavailable={isUnavailable}
              onRetry={handleRetry}
            />
          )}

          {/* Practice Exam Activity */}
          <section
            aria-labelledby="practice-exam-activity-heading"
            className="space-y-4"
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2
                  id="practice-exam-activity-heading"
                  className="text-base font-bold text-brand-text sm:text-lg"
                >
                  Practice Exam Activity
                </h2>
                <p className="text-xs text-brand-text/65 sm:text-sm">
                  Completed attempts for the reporting period and exam you
                  choose
                </p>
              </div>

              <ActivityFilterControls
                period={period}
                fromDate={fromDate}
                toDate={toDate}
                examFilter={examFilter}
                exams={examOptions}
                dateRangeLabel={dateRangeLabel}
                filtersIncomplete={filtersIncomplete}
                onPeriodChange={(nextPeriod) => {
                  setPeriod(nextPeriod);
                  if (nextPeriod !== "custom") {
                    setFromDate("");
                    setToDate("");
                  }
                }}
                onFromDateChange={setFromDate}
                onToDateChange={setToDate}
                onExamFilterChange={setExamFilter}
              />
            </div>

            {status === "loading" && (
              <p role="status" className="py-8 text-sm text-brand-text/70">
                Loading dashboard data...
              </p>
            )}
            {showFigures && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
                <CompletedAttemptsCard
                  attemptsByExam={overview?.attempts_by_exam ?? []}
                  periodScopeLabel={periodScopeLabel}
                  dateRangeShortLabel={dateRangeLabel.replace(" (UTC)", " UTC")}
                  isAllTime={period === "all"}
                  isUnavailable={isUnavailable}
                  onShowAllTime={() => {
                    setPeriod("all");
                    setFromDate("");
                    setToDate("");
                  }}
                  onRetry={handleRetry}
                />

                <PendingReviewsCard
                  totalPending={overview?.pending_question_reviews ?? null}
                  submittedCount={overview?.review_breakdown.submitted ?? null}
                  inReviewCount={overview?.review_breakdown.in_review ?? null}
                  isUnavailable={isUnavailable}
                  onRetry={handleRetry}
                />
              </div>
            )}
          </section>

          <QuickActionsSection />
        </>
      )}
    </section>
  );
}
