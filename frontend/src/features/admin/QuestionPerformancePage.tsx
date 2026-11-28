"use client";

import { useCallback, useEffect, useState } from "react";

import { useDemoSession } from "@/features/auth/AuthProvider";
import { ApiError } from "@/lib/api-client";
import {
  DashboardPeriod,
  getQuestionAnswerRates,
  QuestionAnswerRateRow,
} from "@/lib/admin-dashboard-api";

type LoadStatus = "loading" | "ready" | "error" | "forbidden";

const periodOptions: { value: DashboardPeriod; label: string }[] = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "all", label: "All Time" },
  { value: "custom", label: "Custom dates" },
];

// JHEP-117: lowest correct rates first — the confusing questions the
// administrator wants to review surface at the top.
export default function QuestionPerformancePage() {
  const { token, ready, handleError } = useDemoSession();

  const [status, setStatus] = useState<LoadStatus>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rows, setRows] = useState<QuestionAnswerRateRow[] | null>(null);

  const [period, setPeriod] = useState<DashboardPeriod>("30");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [search, setSearch] = useState("");

  // AC8: an incomplete or inverted custom range is a filter-form
  // state, not an API error — the fetch waits for a valid range so the
  // user gets guidance instead of a 422 error page.
  const filtersIncomplete = period === "custom" &&
    (!(fromDate && toDate) ||
      (fromDate && toDate && toDate < fromDate));

  const load = useCallback(
    async (activeToken: string, filters: Record<string, string | undefined>) => {
      setStatus("loading");
      setLoadError(null);
      try {
        const data = await getQuestionAnswerRates(activeToken, {
          period: (filters.period as DashboardPeriod) ?? "30",
          from: filters.from,
          to: filters.to,
          exam_id: filters.exam_id,
          q: filters.q,
        });
        setRows(data.items);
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
            : "Unable to load the question performance report.",
        );
        setStatus("error");
      }
    },
    [handleError],
  );

  useEffect(() => {
    if (!ready || !token) return;

    // An incomplete custom range never reaches the API — the previous
    // data stays on screen while the user completes the date inputs.
    if (filtersIncomplete) return;

    const filters = {
      period,
      from: fromDate || undefined,
      to: toDate || undefined,
      q: search || undefined,
    };

    // Async body: state transitions happen after the effect returns.
    void (async () => {
      await load(token, filters);
    })();
  }, [
    ready,
    token,
    period,
    fromDate,
    toDate,
    search,
    filtersIncomplete,
    load,
  ]);

  if (!ready || !token || status === "loading") {
    return (
      <p role="status" className="text-sm text-brand-text/70">
        Loading the question performance report...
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
          You do not have permission to view the question performance report.
        </p>
      </div>
    );
  }

  if (status === "error" || rows === null) {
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

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <header className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-brand-text sm:text-3xl">
          Question Performance
        </h1>
        <p className="text-sm text-brand-text/70">
          Correct-answer rates for multiple-choice questions, measured on
          completed attempts in UTC over the selected period. Questions with
          the lowest correct rates appear first.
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
            {periodOptions.map((option) => (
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
          Search questions

          <input
            type="search"
            value={search}
            aria-label="Search questions by text"
            placeholder="Search by question text"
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

      {rows.length === 0 ? (
        <div className="rounded-md border border-brand-border bg-white p-6 shadow-xs">
          <p className="text-sm text-brand-text/60">
            No multiple-choice responses match the selected filters yet.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-brand-border bg-white shadow-xs">
          <table className="w-full text-sm">
            <caption className="sr-only">
              Correct-answer rates per question version, lowest first
            </caption>
            <thead>
              <tr className="border-b border-brand-border text-left text-xs uppercase tracking-wide text-brand-text/55">
                <th scope="col" className="px-4 py-3 font-semibold">
                  Question
                </th>
                <th scope="col" className="px-3 py-3 text-center font-semibold">
                  Version
                </th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">
                  Responses
                </th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">
                  Correct
                </th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">
                  Incorrect / Unanswered
                </th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">
                  Correct rate
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.question_version_id}
                  className="border-b border-brand-border/60 last:border-0"
                >
                  <td className="max-w-sm px-4 py-3 pr-3 text-brand-text">
                    {row.question_preview}
                  </td>
                  <td className="px-3 py-3 text-center tabular-nums text-brand-text/80">
                    v{row.version_number}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-brand-text">
                    {row.responses.toLocaleString("en-US")}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-brand-text">
                    {row.correct.toLocaleString("en-US")}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-brand-text">
                    {row.incorrect_or_unanswered.toLocaleString("en-US")}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {row.correct_rate === null ? (
                      <span className="text-brand-text/60">N/A</span>
                    ) : (
                      <span className="inline-flex items-center gap-2 whitespace-nowrap">
                        <span className="font-semibold tabular-nums text-brand-text">
                          {row.correct_rate.toFixed(1)}%
                        </span>

                        {row.limited_sample && (
                          <span className="rounded bg-brand-secondary/40 px-2 py-0.5 text-xs font-medium text-brand-text/70">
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
