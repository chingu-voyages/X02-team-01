"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import PageHeader from "@/components/layouts/PageHeader";
import { useDemoSession } from "@/features/auth/AuthProvider";
import { ApiError } from "@/lib/api-client";
import {
  type DashboardFilters,
  type DashboardOverview,
  type DashboardPeriod,
  getDashboardOverview,
} from "@/lib/admin-dashboard-api";
import ActivityFilterControls from "./ActivityFilterControls";
import AdminAccessDenied from "./AdminAccessDenied";
import CompletedAttemptsCard from "./CompletedAttemptsCard";
import PendingReviewsCard from "./PendingReviewsCard";
import PlatformOverviewGrid from "./PlatformOverviewGrid";
import QuickActionsSection from "./QuickActionsSection";

type LoadStatus = "loading" | "ready" | "error" | "forbidden";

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

  const [status, setStatus] = useState<LoadStatus>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [overview, setOverview] = useState<DashboardOverview | null>(null);

  const [period, setPeriod] = useState<DashboardPeriod>("30");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [examFilter, setExamFilter] = useState("");

  const filtersIncomplete =
    period === "custom" &&
    (!(fromDate && toDate) || Boolean(fromDate && toDate && toDate < fromDate));

  const load = useCallback(
    async (activeToken: string, filters: DashboardFilters) => {
      setStatus("loading");
      setLoadError(null);

      try {
        const data = await getDashboardOverview(activeToken, filters);
        setOverview(data);
        setStatus("ready");
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          handleError(error);
          return;
        }
        if (error instanceof ApiError && error.status === 403) {
          setStatus("forbidden");
          return;
        }
        setOverview(null);
        setLoadError(
          error instanceof Error
            ? error.message
            : "We couldn't load dashboard data.",
        );
        setStatus("error");
      }
    },
    [handleError],
  );

  useEffect(() => {
    if (!ready || !token) return;
    if (filtersIncomplete) return;

    const filters: DashboardFilters = {
      period,
      from: fromDate || undefined,
      to: toDate || undefined,
      exam_id: examFilter || undefined,
    };

    void (async () => {
      await load(token, filters);
    })();
  }, [
    ready,
    token,
    period,
    fromDate,
    toDate,
    examFilter,
    filtersIncomplete,
    load,
  ]);

  function handleRetry() {
    if (!token) return;
    void load(token, {
      period,
      from: fromDate || undefined,
      to: toDate || undefined,
      exam_id: examFilter || undefined,
    });
  }

  if (!ready || !token) {
    return (
      <p role="status" className="text-sm text-brand-text/70">
        Checking session...
      </p>
    );
  }

  if (status === "forbidden") {
    return <AdminAccessDenied />;
  }

  const isUnavailable = status === "error";
  const selectedExam = overview?.attempts_by_exam.find(
    (row) => row.exam_id === examFilter,
  );
  const examLabel = selectedExam ? selectedExam.title : "All exams";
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

      {status === "loading" && !overview ? (
        <p role="status" className="py-8 text-sm text-brand-text/70">
          Loading dashboard data...
        </p>
      ) : (
        <>
          <PlatformOverviewGrid
            overview={overview}
            periodScopeLabel={periodScopeLabel}
            isUnavailable={isUnavailable}
            onRetry={handleRetry}
          />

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
                exams={overview?.attempts_by_exam ?? []}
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
          </section>

          <QuickActionsSection />
        </>
      )}
    </section>
  );
}
