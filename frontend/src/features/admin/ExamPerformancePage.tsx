"use client";

import { useCallback, useEffect, useState } from "react";

import { useDemoSession } from "@/features/auth/AuthProvider";
import { ApiError } from "@/lib/api-client";
import {
  DashboardPeriod,
  getExamPerformance,
  ExamPerformanceReport,
} from "@/lib/admin-dashboard-api";

type LoadStatus = "loading" | "ready" | "error" | "forbidden";

const PERIOD_OPTIONS: { value: DashboardPeriod; label: string }[] = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "all", label: "All Time" },
  { value: "custom", label: "Custom dates" },
];

// JHEP-116: final scores and pass rates per practice exam. Attempts with
// ungraded written answers are reported as Pending Grading and never
// enter the score/pass/fail aggregates.
export default function ExamPerformancePage() {
  const { token, ready, handleError } = useDemoSession();

  const [status, setStatus] = useState<LoadStatus>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [report, setReport] = useState<ExamPerformanceReport | null>(null);

  const [period, setPeriod] = useState<DashboardPeriod>("30");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [search, setSearch] = useState("");

  // AC8/filter gating: an incomplete or inverted custom range is a
  // filter-form state, not an API error.
  const filtersIncomplete = period === "custom" &&
    (!(fromDate && toDate) ||
      (fromDate && toDate && toDate < fromDate));

  const load = useCallback(
    async (activeToken: string, filters: Record<string, string | undefined>) => {
      setStatus("loading");
      setLoadError(null);
      try {
        const data = await getExamPerformance(activeToken, {
          period: (filters.period as DashboardPeriod) ?? "30",
          from: filters.from,
          to: filters.to,
          exam_id: filters.exam_id,
          q: filters.q,
        });
        setReport(data);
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
        setLoadError(
          error instanceof Error
            ? error.message
            : "Unable to load the exam performance report.",
        );
        setStatus("error");
      }
    },
    [handleError],
  );

  useEffect(() => {
    if (!ready || !token) return;

    if (filtersIncomplete) return;

    const filters = {
      period,
      from: fromDate || undefined,
      to: toDate || undefined,
      q: search || undefined,
    };

    void (async () => {
      await load(token, filters);
    })();
  }, [ready, token, period, fromDate, toDate, search, filtersIncomplete, load]);

  if (!ready || !token || status === "loading") {
    return (
      <p role="status" className="text-sm text-brand-text/70">
        Loading the exam performance report...
      </p>
    );
  }

  if (status === "forbidden") {
    return (
      <div className="rounded-md border border-brand-border bg-white p-6 shadow-xs">
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          You do not have permission to view the exam performance report.
        </p>
      </div>
    );
  }

  if (status === "error" || report === null) {
    return (
      <div className="rounded-md border border-brand-border bg-white p-6 shadow-xs">
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {loadError ?? "The report is unavailable."}
        </p>

        <button
          type="button"
          onClick={() => {
            if (token)
              void load(token, {
                period,
                from: fromDate || undefined,
                to: toDate || undefined,
                q: search || undefined,
              });
          }}
          className="mt-4 cursor-pointer rounded-md bg-brand-accent px-4 py-2 text-sm font-semibold text-brand-text transition-colors hover:bg-brand-accent-tint"
        >
          Retry
        </button>
      </div>
    );
  }

  const rate = (value: number | null) =>
    value === null ? <span className="text-brand-text/60">N/A</span> : (
      <span className="font-semibold tabular-nums text-brand-text">
        {value.toFixed(1)}%
      </span>
    );

  const cards = [
    { label: "Graded Attempts", value: report.graded_attempts },
    {
      label: "Average Score",
      value:
        report.average_score_pct === null
          ? "N/A"
          : `${report.average_score_pct.toFixed(1)}%`,
    },
    { label: "Pass Count", value: report.pass_count },
    { label: "Fail Count", value: report.fail_count },
    {
      label: "Pass Rate",
      value: report.pass_rate === null ? "N/A" : `${report.pass_rate.toFixed(1)}%`,
    },
    {
      label: "Fail Rate",
      value: report.fail_rate === null ? "N/A" : `${report.fail_rate.toFixed(1)}%`,
    },
    { label: "Pending Grading", value: report.pending_grading },
  ];

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <header className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-brand-text sm:text-3xl">
          Exam Performance
        </h1>
        <p className="text-sm text-brand-text/70">
          Final scores and pass rates on completed attempts, measured in UTC
          over the selected period. Attempts awaiting written-answer grading
          are shown separately and never counted as passed or failed.
        </p>
      </header>

      <form
        aria-label="Report filters"
        className="flex flex-wrap items-end gap-3 rounded-md border border-brand-border bg-white p-4 shadow-xs"
        onSubmit={(event) => event.preventDefault()}
      >
        <label className="text-sm font-semibold">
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
            className="mt-1 block w-44 rounded-md border border-brand-border bg-brand-surface/50 px-3 py-2 text-sm font-normal focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
          >
            {PERIOD_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        {period === "custom" && (
          <>
            <label className="text-sm font-semibold">
              From

              <input
                type="date"
                value={fromDate}
                aria-label="Period start date"
                onChange={(event) => setFromDate(event.target.value)}
                className="mt-1 block rounded-md border border-brand-border bg-brand-surface/50 px-3 py-2 text-sm font-normal focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
              />
            </label>

            <label className="text-sm font-semibold">
              To

              <input
                type="date"
                value={toDate}
                aria-label="Period end date"
                onChange={(event) => setToDate(event.target.value)}
                className="mt-1 block rounded-md border border-brand-border bg-brand-surface/50 px-3 py-2 text-sm font-normal focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
              />
            </label>
          </>
        )}

        <label className="text-sm font-semibold">
          Search exams

          <input
            type="search"
            value={search}
            aria-label="Search exams by name"
            placeholder="Search by exam name"
            onChange={(event) => setSearch(event.target.value)}
            className="mt-1 block w-64 rounded-md border border-brand-border bg-brand-surface/50 px-3 py-2 text-sm font-normal focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
          />
        </label>

        {filtersIncomplete && (
          <p role="status" className="text-sm text-brand-text/60">
            {!fromDate || !toDate
              ? "Select a start and end date to apply the custom period."
              : "The end date must not be before the start date."}
          </p>
        )}
      </form>

      {/* Summary cards (AC1) */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 xl:grid-cols-7">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-md border border-brand-border bg-white p-4 shadow-xs"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-text/60">
              {card.label}
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-brand-text">
              {typeof card.value === "number"
                ? card.value.toLocaleString("en-US")
                : card.value}
            </p>
          </div>
        ))}
      </div>

      {/* By-exam table */}
      <div className="overflow-x-auto rounded-md border border-brand-border bg-white shadow-xs">
        <table className="w-full text-sm">
          <caption className="sr-only">
            Exam performance grouped by exam, most attempts first
          </caption>
          <thead>
            <tr className="border-b border-brand-border text-left text-xs uppercase tracking-wide text-brand-text/55">
              <th scope="col" className="px-4 py-3 font-semibold">
                Exam
              </th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">
                Graded
              </th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">
                Passed
              </th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">
                Failed
              </th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">
                Pass rate
              </th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">
                Fail rate
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Avg score
              </th>
            </tr>
          </thead>
          <tbody>
            {report.by_exam.map((row) => (
              <tr
                key={row.exam_id ?? row.title}
                className="border-b border-brand-border/60 last:border-0"
              >
                <td className="max-w-sm px-4 py-3 pr-3 text-brand-text">
                  {row.title}
                  {row.limited_sample && (
                    <span className="ml-2 inline-block rounded bg-brand-secondary/40 px-2 py-0.5 text-xs font-medium text-brand-text/70">
                      Limited sample
                    </span>
                  )}
                </td>
                <td className="px-3 py-3 text-right tabular-nums text-brand-text">
                  {row.graded_attempts.toLocaleString("en-US")}
                </td>
                <td className="px-3 py-3 text-right tabular-nums text-brand-text">
                  {row.pass_count.toLocaleString("en-US")}
                </td>
                <td className="px-3 py-3 text-right tabular-nums text-brand-text">
                  {row.fail_count.toLocaleString("en-US")}
                </td>
                <td className="px-3 py-3 text-right">{rate(row.pass_rate)}</td>
                <td className="px-3 py-3 text-right">{rate(row.fail_rate)}</td>
                <td className="px-4 py-3 text-right">
                  {row.average_score_pct === null ? (
                    <span className="text-brand-text/60">N/A</span>
                  ) : (
                    <span className="tabular-nums text-brand-text">
                      {row.average_score_pct.toFixed(1)}%
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {report.by_exam.length === 0 && (
          <p className="p-6 text-sm text-brand-text/60">
            No completed graded attempts match the selected filters yet.
          </p>
        )}
      </div>

      {report.pending_grading > 0 && (
        <p
          role="status"
          className="rounded-md border border-brand-border bg-white px-4 py-3 text-sm text-brand-text/70 shadow-xs"
        >
          {report.pending_grading} attempt
          {report.pending_grading === 1 ? "" : "s"} still awaiting
          written-answer grading — excluded from the score, pass and fail
          counts above.
        </p>
      )}
    </section>
  );
}
