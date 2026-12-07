"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";

import { useDemoSession } from "@/features/auth/AuthProvider";
import { useScopedReport } from "../useScopedReport";
import {
  type DashboardFilters,
  type DashboardPeriod,
  getQuestionAnswerRates,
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

// JHEP-117: lowest correct rates first — the confusing questions the
// administrator wants to review surface at the top.
export default function QuestionPerformancePage() {
  const { token, ready, handleError } = useDemoSession();
  if (!ready || !token) {
    return (
      <p role="status" className="text-sm text-brand-text/70">
        Loading the question performance report...
      </p>
    );
  }
  return (
    <QuestionPerformanceReport
      key={token}
      token={token}
      handleError={handleError}
    />
  );
}

function QuestionPerformanceReport({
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

  // AC8: an incomplete or inverted custom range is a filter-form
  // state, not an API error — the fetch waits for a valid range so the
  // user gets guidance instead of a 422 error page.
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
    fetchReport: getQuestionAnswerRates,
    onUnauthorized: handleError,
    fallbackError: "Unable to load the question performance report.",
  });
  // Incomplete dates preserve the last valid report, explicitly labeled below.
  const rows = (status === "waiting" ? previous?.data : data)?.items ?? null;

  if (status === "forbidden") {
    return (
      <div className="rounded-2xl border border-brand-border bg-white p-6 shadow-2xs">
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          You do not have permission to view the question performance report.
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

  return (
    <section className="mx-auto max-w-6xl space-y-6 text-brand-text">
      <PageHeader
        title="Question Performance"
        subtitle="Correct-answer rates for multiple-choice questions, measured on completed attempts in UTC over the selected period. Questions with the lowest correct rates appear first."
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
          Search questions
          <div className="relative mt-1.5">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-brand-text/45"
            />
            <input
              type="search"
              value={search}
              aria-label="Search questions by text"
              placeholder="Search by question text"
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
          Loading the question performance report...
        </p>
      )}
      {rows === null ? null : rows.length === 0 ? (
        <div className="rounded-2xl border border-brand-border bg-white p-6 shadow-2xs">
          <p className="text-sm text-brand-text/65">
            No multiple-choice responses match the selected filters yet.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-brand-border bg-white shadow-2xs">
          <table className="w-full text-sm">
            <caption className="sr-only">
              Correct-answer rates per question version, lowest first
            </caption>
            <thead className="border-b border-brand-border bg-brand-surface/75">
              <tr className="text-left text-[11px] uppercase tracking-wider text-brand-text/65">
                <th scope="col" className="px-5 py-3.5 font-bold">
                  Question
                </th>
                <th scope="col" className="px-3 py-3.5 text-center font-bold">
                  Version
                </th>
                <th scope="col" className="px-3 py-3.5 text-right font-bold">
                  Responses
                </th>
                <th scope="col" className="px-3 py-3.5 text-right font-bold">
                  Correct
                </th>
                <th scope="col" className="px-3 py-3.5 text-right font-bold">
                  Incorrect / Unanswered
                </th>
                <th scope="col" className="px-5 py-3.5 text-right font-bold">
                  Correct rate
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border/60">
              {rows.map((row) => (
                <tr
                  key={row.question_version_id}
                  className="transition-colors hover:bg-brand-surface/40"
                >
                  <td className="max-w-sm px-5 py-3.5 pr-3 font-medium text-brand-text">
                    {row.question_preview}
                  </td>
                  <td className="px-3 py-3.5 text-center tabular-nums">
                    <span className="inline-block rounded-md bg-brand-surface px-2 py-0.5 font-mono text-xs font-semibold text-brand-primary">
                      v{row.version_number}
                    </span>
                  </td>
                  <td className="px-3 py-3.5 text-right font-medium tabular-nums text-brand-text">
                    {row.responses.toLocaleString("en-US")}
                  </td>
                  <td className="px-3 py-3.5 text-right font-medium tabular-nums text-emerald-700">
                    {row.correct.toLocaleString("en-US")}
                  </td>
                  <td className="px-3 py-3.5 text-right font-medium tabular-nums text-rose-600">
                    {row.incorrect_or_unanswered.toLocaleString("en-US")}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    {row.correct_rate === null ? (
                      <span className="text-brand-text/60">N/A</span>
                    ) : (
                      <span className="inline-flex items-center justify-end gap-2.5 whitespace-nowrap">
                        <span
                          aria-hidden="true"
                          className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-brand-surface sm:inline-block"
                        >
                          <span
                            className={`block h-full rounded-full ${getRateBarColor(row.correct_rate)}`}
                            style={{
                              width: `${Math.min(100, Math.max(0, row.correct_rate))}%`,
                            }}
                          />
                        </span>

                        <span className="min-w-12 font-semibold tabular-nums text-brand-text">
                          {row.correct_rate.toFixed(1)}%
                        </span>

                        {row.limited_sample && (
                          <span className="rounded-full border border-amber-200/80 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            Limited sample
                          </span>
                        )}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
