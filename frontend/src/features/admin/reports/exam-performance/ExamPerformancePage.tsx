"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";

import { useDemoSession } from "@/features/auth/AuthProvider";
import { useScopedReport } from "../useScopedReport";
import {
  DashboardPeriod,
  getExamPerformance,
  type DashboardFilters,
} from "@/lib/admin-dashboard-api";
import PageHeader from "@/components/layouts/PageHeader";

const periodOptions: { value: DashboardPeriod; label: string }[] = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "all", label: "All Time" },
  { value: "custom", label: "Custom dates" },
];

function getRateBarColor(rate: number): string {
  if (rate < 40) return "bg-rose-500";
  if (rate < 70) return "bg-[#f98b24]";
  return "bg-emerald-500";
}

function RateCell({
  value,
  showBar = false,
}: {
  value: number | null;
  showBar?: boolean;
}) {
  if (value === null) {
    return <span className="text-brand-text/60">N/A</span>;
  }

  return (
    <span className="inline-flex items-center justify-end gap-2.5 whitespace-nowrap">
      {showBar && (
        <span
          aria-hidden="true"
          className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-brand-surface sm:inline-block"
        >
          <span
            className={`block h-full rounded-full ${getRateBarColor(value)}`}
            style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
          />
        </span>
      )}
      <span className="min-w-12 font-semibold tabular-nums text-brand-text">
        {value.toFixed(1)}%
      </span>
    </span>
  );
}

// JHEP-116: final scores and pass rates per practice exam. Attempts with
// ungraded written answers are reported as Pending Grading and never
// enter the score/pass/fail aggregates.
export default function ExamPerformancePage() {
  const { token, ready, handleError } = useDemoSession();

  if (!ready || !token) {
    return (
      <p role="status" className="text-sm text-brand-text/70">
        Loading the exam performance report...
      </p>
    );
  }

  return (
    <ExamPerformanceReportContent
      key={token}
      token={token}
      handleError={handleError}
    />
  );
}

function ExamPerformanceReportContent({
  token,
  handleError,
}: {
  token: string;
  handleError: ReturnType<typeof useDemoSession>["handleError"];
}) {
  const [period, setPeriod] = useState<DashboardPeriod>("30");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [search, setSearch] = useState("");

  // AC8/filter gating: an incomplete or inverted custom range is a
  // filter-form state, not an API error.
  const filtersIncomplete =
    period === "custom" &&
    (!(fromDate && toDate) || (fromDate && toDate && toDate < fromDate));

  const filters = useMemo<DashboardFilters & { q?: string }>(
    () => ({
      period,
      from: fromDate || undefined,
      to: toDate || undefined,
      exam_id: undefined,
      q: search || undefined,
    }),
    [period, fromDate, toDate, search],
  );

  const {
    status,
    data,
    error: loadError,
    previous,
    retry,
  } = useScopedReport({
    token,
    filters,
    enabled: !filtersIncomplete,
    fetchReport: getExamPerformance,
    onUnauthorized: handleError,
    fallbackError: "Unable to load the exam performance report.",
  });

  const report = status === "waiting" ? (previous?.data ?? null) : data;

  if (status === "forbidden") {
    return (
      <div className="rounded-2xl border border-brand-border bg-white p-6 shadow-2xs">
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          You do not have permission to view the exam performance report.
        </p>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="rounded-2xl border border-brand-border bg-white p-6 shadow-2xs">
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {loadError ?? "The report is unavailable."}
        </p>

        <button
          type="button"
          onClick={retry}
          className="mt-4 cursor-pointer rounded-xl bg-brand-accent px-4 py-2 text-sm font-semibold text-brand-text transition-colors hover:bg-brand-accent-tint"
        >
          Retry
        </button>
      </div>
    );
  }

  const cards = report
    ? [
        {
          label: "Graded Attempts",
          value: report.graded_attempts,
          tone: "text-brand-text",
        },
        {
          label: "Average Score",
          value:
            report.average_score_pct === null
              ? "N/A"
              : `${report.average_score_pct.toFixed(1)}%`,
          tone: "text-brand-text",
        },
        {
          label: "Pass Count",
          value: report.pass_count,
          tone: "text-emerald-700",
        },
        {
          label: "Fail Count",
          value: report.fail_count,
          tone: "text-rose-600",
        },
        {
          label: "Pass Rate",
          value:
            report.pass_rate === null
              ? "N/A"
              : `${report.pass_rate.toFixed(1)}%`,
          tone: "text-emerald-700",
        },
        {
          label: "Fail Rate",
          value:
            report.fail_rate === null
              ? "N/A"
              : `${report.fail_rate.toFixed(1)}%`,
          tone: "text-rose-600",
        },
        {
          label: "Pending Grading",
          value: report.pending_grading,
          tone:
            report.pending_grading > 0 ? "text-amber-700" : "text-brand-text",
        },
      ]
    : [];

  return (
    <section className="mx-auto max-w-6xl space-y-6 text-brand-text">
      <PageHeader
        title="Exam Performance"
        subtitle="Final scores and pass rates on completed attempts, measured in UTC over the selected period. Attempts awaiting written-answer grading are shown separately and never counted as passed or failed."
      />

      <form
        aria-label="Report filters"
        className="flex flex-wrap items-end gap-4 rounded-2xl border border-brand-border bg-brand-surface p-4 shadow-2xs sm:p-5"
        onSubmit={(event) => event.preventDefault()}
      >
        <label className="block text-xs font-bold uppercase tracking-wider text-brand-text/70">
          Reporting period
          <select
            value={period}
            aria-label="Reporting period"
            onChange={(event) => {
              const value = event.target.value as DashboardPeriod;
              setPeriod(value);
              if (value !== "custom") {
                setFromDate("");
                setToDate("");
              }
            }}
            className="mt-1.5 block min-h-10 w-44 rounded-xl border border-brand-border bg-brand-surface/50 px-3 py-2 text-sm font-normal tracking-normal normal-case text-brand-text focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
          >
            {periodOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        {period === "custom" && (
          <>
            <label className="block text-xs font-bold uppercase tracking-wider text-brand-text/70">
              From
              <input
                type="date"
                value={fromDate}
                aria-label="Period start date"
                onChange={(event) => setFromDate(event.target.value)}
                className="mt-1.5 block min-h-10 rounded-xl border border-brand-border bg-brand-surface/50 px-3 py-2 text-sm font-normal tracking-normal normal-case text-brand-text focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
              />
            </label>

            <label className="block text-xs font-bold uppercase tracking-wider text-brand-text/70">
              To
              <input
                type="date"
                value={toDate}
                aria-label="Period end date"
                onChange={(event) => setToDate(event.target.value)}
                className="mt-1.5 block min-h-10 rounded-xl border border-brand-border bg-brand-surface/50 px-3 py-2 text-sm font-normal tracking-normal normal-case text-brand-text focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
              />
            </label>
          </>
        )}

        <label className="block min-w-60 flex-1 text-xs font-bold uppercase tracking-wider text-brand-text/70">
          Search exams
          <div className="relative mt-1.5">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-brand-text/45"
            />
            <input
              type="search"
              value={search}
              aria-label="Search exams by name"
              placeholder="Search by exam name"
              onChange={(event) => setSearch(event.target.value)}
              className="block min-h-10 w-full rounded-xl border border-brand-border bg-brand-surface/50 py-2 pr-3.5 pl-9 text-sm font-normal tracking-normal normal-case text-brand-text focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
            />
          </div>
        </label>

        {filtersIncomplete && (
          <p role="status" className="w-full text-sm text-brand-text/65">
            {!fromDate || !toDate
              ? "Select a start and end date to apply the custom period."
              : "The end date must not be before the start date."}
          </p>
        )}
      </form>

      {status === "waiting" && previous && (
        <p className="text-sm text-brand-text/70">
          Showing the previous report until the custom dates are complete.
        </p>
      )}

      {status === "loading" && (
        <p role="status" className="text-sm text-brand-text/70">
          Loading the exam performance report...
        </p>
      )}

      {report !== null && (
        <>
          {/* Summary cards (AC1) */}
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
            {cards.map((card) => (
              <div
                key={card.label}
                className="flex flex-col justify-between rounded-2xl border border-brand-border bg-white p-4 shadow-2xs sm:p-5"
              >
                <p className="text-[11px] font-bold uppercase tracking-wider text-brand-text/65">
                  {card.label}
                </p>
                <p
                  className={`mt-2.5 text-2xl font-bold tabular-nums sm:text-3xl ${card.tone}`}
                >
                  {typeof card.value === "number"
                    ? card.value.toLocaleString("en-US")
                    : card.value}
                </p>
              </div>
            ))}
          </div>

          {/* By-exam table */}
          <div className="overflow-x-auto rounded-2xl border border-brand-border bg-white shadow-2xs">
            <table className="w-full text-sm">
              <caption className="sr-only">
                Exam performance grouped by exam, most attempts first
              </caption>
              <thead className="border-b border-brand-border bg-brand-surface/75">
                <tr className="text-left text-[11px] uppercase tracking-wider text-brand-text/65">
                  <th scope="col" className="px-5 py-3.5 font-bold">
                    Exam
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3.5 text-right font-bold"
                  >
                    Graded
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3.5 text-right font-bold"
                  >
                    Passed
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3.5 text-right font-bold"
                  >
                    Failed
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3.5 text-right font-bold"
                  >
                    Pass rate
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3.5 text-right font-bold"
                  >
                    Fail rate
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 text-right font-bold"
                  >
                    Avg score
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-border/60">
                {report.by_exam.map((row) => (
                  <tr
                    key={row.exam_id ?? row.title}
                    className="transition-colors hover:bg-brand-surface/40"
                  >
                    <td className="max-w-sm px-5 py-3.5 pr-3 font-medium text-brand-text">
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <span>{row.title}</span>
                        {row.limited_sample && (
                          <span className="rounded-full border border-amber-200/80 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            Limited sample
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-3.5 text-right font-medium tabular-nums text-brand-text">
                      {row.graded_attempts.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-3.5 text-right font-medium tabular-nums text-emerald-700">
                      {row.pass_count.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-3.5 text-right font-medium tabular-nums text-rose-600">
                      {row.fail_count.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-3.5 text-right">
                      <RateCell value={row.pass_rate} showBar />
                    </td>
                    <td className="px-3 py-3.5 text-right">
                      <RateCell value={row.fail_rate} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <RateCell value={row.average_score_pct} showBar />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {report.by_exam.length === 0 && (
              <p className="p-6 text-sm text-brand-text/65">
                No completed graded attempts match the selected filters yet.
              </p>
            )}
          </div>

          {report.pending_grading > 0 && (
            <p
              role="status"
              className="rounded-2xl border border-amber-200/80 bg-amber-50/70 px-5 py-3.5 text-sm font-medium text-amber-900 shadow-2xs"
            >
              {report.pending_grading} attempt
              {report.pending_grading === 1 ? "" : "s"} still awaiting
              written-answer grading — excluded from the score, pass and fail
              counts above.
            </p>
          )}
        </>
      )}
    </section>
  );
}