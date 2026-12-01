import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Clock,
  FileSearch,
  RotateCcw,
} from "lucide-react";

interface PendingReviewsCardProps {
  totalPending: number | null;
  submittedCount: number | null;
  inReviewCount: number | null;
  isUnavailable: boolean;
  onRetry: () => void;
}

export default function PendingReviewsCard({
  totalPending,
  submittedCount,
  inReviewCount,
  isUnavailable,
  onRetry,
}: PendingReviewsCardProps) {
  const hasPartialOrFullFailure =
    isUnavailable ||
    totalPending === null ||
    submittedCount === null ||
    inReviewCount === null;

  return (
    <article
      aria-labelledby="requires-attention-heading"
      className="flex flex-col justify-between rounded-2xl border border-brand-accent/30 bg-[linear-gradient(180deg,#ffd7ae_0%,#ffe7d0_48%,#fff1e3_100%)] p-6 shadow-xs sm:p-7 lg:col-span-2"
    >
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-amber-950/85">
          Requires attention
        </p>

        <h3
          id="requires-attention-heading"
          className="mt-1.5 text-lg font-bold text-brand-text sm:text-xl"
        >
          Pending Question Reviews
        </h3>

        <p className="mt-1.5 text-4xl font-bold tracking-tight tabular-nums text-brand-text">
          {hasPartialOrFullFailure
            ? "—"
            : totalPending.toLocaleString("en-US")}
        </p>

        {/* Breakdown rows */}
        <div className="mt-5 space-y-3">
          {/* Submitted row */}
          <div className="flex items-center justify-between rounded-2xl border border-brand-accent/25 bg-white px-4 py-3.5 shadow-2xs">
            <span className="inline-flex items-center gap-2 rounded-full border border-brand-accent/30 bg-brand-accent-tint px-3.5 py-1.5 text-xs font-bold text-amber-950 sm:text-sm">
              <Clock aria-hidden="true" className="size-4 text-amber-900" />
              <span>Submitted</span>
            </span>

            {isUnavailable || submittedCount === null ? (
              <span className="text-lg font-bold text-brand-text">—</span>
            ) : (
              <span className="text-lg font-bold tabular-nums text-brand-text sm:text-xl">
                {submittedCount.toLocaleString("en-US")}
              </span>
            )}
          </div>

          {/* In Review row */}
          <div className="flex items-center justify-between rounded-2xl border border-brand-accent/25 bg-white px-4 py-3.5 shadow-2xs">
            <span className="inline-flex items-center gap-2 rounded-full border border-brand-border bg-brand-surface px-3.5 py-1.5 text-xs font-bold text-brand-primary sm:text-sm">
              <FileSearch aria-hidden="true" className="size-4" />
              <span>In Review</span>
            </span>

            {isUnavailable || inReviewCount === null ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
                <AlertCircle aria-hidden="true" className="size-3.5" />
                <span>Unavailable</span>
              </span>
            ) : (
              <span className="text-lg font-bold tabular-nums text-brand-text sm:text-xl">
                {inReviewCount.toLocaleString("en-US")}
              </span>
            )}
          </div>
        </div>

        {/* Summary explanation */}
        <p className="mt-4 text-xs font-semibold leading-5 text-amber-950/90 sm:text-sm">
          {hasPartialOrFullFailure
            ? "The total is hidden until both counts load, so it always matches the KPI card."
            : `${submittedCount} Submitted + ${inReviewCount} In Review = ${totalPending} pending · Current snapshot`}
        </p>
      </div>

      {/* Action buttons */}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        {hasPartialOrFullFailure && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-brand-primary bg-white px-4 py-3 text-xs font-semibold text-brand-primary transition-colors hover:bg-brand-surface sm:text-sm"
          >
            <RotateCcw aria-hidden="true" className="size-4" />
            <span>Try again</span>
          </button>
        )}

        <Link
          href="/admin/questions?review_status=review_queue"
          className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-primary px-6 py-3 text-sm font-bold text-white shadow-md shadow-brand-primary/25 transition-colors hover:bg-brand-primary-dark sm:text-base"
        >
          <span>Open Review Queue</span>
          <ArrowRight aria-hidden="true" className="size-4 stroke-[2.25]" />
        </Link>
      </div>
    </article>
  );
}