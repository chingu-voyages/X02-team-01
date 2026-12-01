import Link from "next/link";
import { AlertCircle, ArrowRight, RotateCcw, Sparkles } from "lucide-react";
import type { AttemptByExam } from "@/features/admin/shared/api/admin-dashboard-api";

interface CompletedAttemptsCardProps {
  attemptsByExam: readonly AttemptByExam[];
  periodScopeLabel: string;
  dateRangeShortLabel: string;
  isAllTime: boolean;
  isUnavailable: boolean;
  onShowAllTime: () => void;
  onRetry: () => void;
}

export default function CompletedAttemptsCard({
  attemptsByExam,
  periodScopeLabel,
  dateRangeShortLabel,
  isAllTime,
  isUnavailable,
  onShowAllTime,
  onRetry,
}: CompletedAttemptsCardProps) {
  return (
    <article
      aria-labelledby="completed-attempts-heading"
      className="flex flex-col justify-between rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6 lg:col-span-3"
    >
      <div>
        <h3
          id="completed-attempts-heading"
          className="text-base font-bold text-brand-text sm:text-lg"
        >
          Completed Attempts by Exam
        </h3>
        <p className="mt-0.5 text-xs text-brand-text/65">{periodScopeLabel}</p>

        {/* Error state */}
        {isUnavailable ? (
          <div className="mt-5 space-y-4">
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/80 p-4 text-xs text-red-800 sm:text-sm"
            >
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-red-600"
              />
              <div className="space-y-1">
                <p className="font-semibold">Attempt data is unavailable</p>
                <p className="text-red-700/90">
                  We couldn&apos;t load completed attempts. No figures are shown
                  until the data loads — nothing here is a zero.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-brand-primary bg-white px-4 py-2 text-xs font-semibold text-brand-primary transition-colors hover:bg-brand-surface sm:text-sm"
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              <span>Try again</span>
            </button>
          </div>
        ) : attemptsByExam.length === 0 ? (
          /* Empty state */
          <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-brand-border bg-brand-surface/35 px-6 py-10 text-center">
            <span
              aria-hidden="true"
              className="inline-flex size-12 items-center justify-center rounded-full bg-brand-accent-tint text-brand-primary"
            >
              <Sparkles className="size-5" />
            </span>

            <p className="mt-4 text-base font-bold text-brand-text">
              No completed attempts in this period
            </p>
            <p className="mt-1.5 max-w-sm text-xs leading-5 text-brand-text/65 sm:text-sm">
              No practice exams were completed during {dateRangeShortLabel}.
              This is a valid result, not missing data.
            </p>

            {!isAllTime && (
              <button
                type="button"
                onClick={onShowAllTime}
                className="mt-5 inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl border border-brand-primary bg-white px-5 py-2 text-xs font-semibold text-brand-primary transition-colors hover:bg-brand-surface sm:text-sm"
              >
                Show all time
              </button>
            )}
          </div>
        ) : (
          /* Attempts table */
          <table className="mt-5 w-full text-sm">
            <caption className="sr-only">
              Completed attempts grouped by exam, highest count first
            </caption>
            <thead>
              <tr className="border-b border-brand-border text-left text-[11px] font-bold uppercase tracking-wider text-brand-text/55">
                <th scope="col" className="pb-2.5 pr-3">
                  Practice exam
                </th>
                <th scope="col" className="pb-2.5 text-right">
                  Attempts
                </th>
              </tr>
            </thead>
            <tbody>
              {attemptsByExam.map((row) => (
                <tr
                  key={row.exam_id ?? "legacy"}
                  className="border-b border-brand-border/60 last:border-0"
                >
                  <td className="py-3.5 pr-3 font-medium text-brand-text">
                    {row.title}
                  </td>
                  <td className="py-3.5 text-right font-bold tabular-nums text-brand-text">
                    {row.count.toLocaleString("en-US")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Footer row */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 pt-2 text-xs">
        <span className="text-brand-text/60">
          Completed submissions only · Most attempts first
        </span>

        <Link
          href="/admin/dashboard/question-rates"
          className="inline-flex items-center gap-1.5 font-semibold text-brand-primary transition-colors hover:text-brand-primary-dark"
        >
          <span>View Exam Performance</span>
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </Link>
      </div>
    </article>
  );
}
