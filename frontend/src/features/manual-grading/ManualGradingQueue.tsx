"use client";

import PageHeader from "@/components/layouts/PageHeader";

import GradingQueueCard from "./GradingQueueCard";
import { secondaryControlStyle } from "@/lib/manual-grading-ui";
import {
  useManualGradingQueue,
  type QueueFilter,
} from "@/hooks/useManualGradingQueue";

const filters: { value: QueueFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "short_answer", label: "Short answers" },
  { value: "essay", label: "Essays" },
];

export default function ManualGradingQueue() {
  const {
    ready,
    canReview,
    status,
    permissions,
    queue,
    filter,
    setFilter,
    error,
    retry,
  } = useManualGradingQueue();

  if (!ready) {
    return (
      <p role="status" className="text-sm text-brand-text/70">
        Checking session...
      </p>
    );
  }

  if (!canReview) {
    return (
      <p
        role="alert"
        className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm font-medium text-red-900"
      >
        Only administrators and contributors can review written responses.
      </p>
    );
  }

  return (
    <section className="mx-auto max-w-6xl space-y-6 text-brand-text">
      <PageHeader
        stepLabel="Admin Console · Grading"
        title="Manual Grading"
        subtitle="Review submitted written responses. Scores are final once recorded; revisions stay in the grading history."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter responses by type"
          className="flex flex-wrap gap-2"
        >
          {filters.map((option) => {
            const disabled =
              option.value === "short_answer"
                ? !permissions.short_answer
                : option.value === "essay"
                  ? !permissions.essay
                  : false;

            return (
              <button
                key={option.value}
                type="button"
                disabled={disabled}
                aria-pressed={filter === option.value}
                onClick={() => setFilter(option.value)}
                className="cursor-pointer rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-semibold text-brand-text shadow-2xs transition-colors hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:border-brand-primary aria-pressed:bg-brand-primary aria-pressed:text-white"
              >
                {option.label}
              </button>
            );
          })}
        </div>

        {status === "ready" && (
          <p role="status" className="text-sm font-medium text-brand-text/70">
            {queue.items.length}{" "}
            {queue.items.length === 1 ? "response" : "responses"} waiting
          </p>
        )}
      </div>

      {status === "loading" && (
        <p
          role="status"
          className="rounded-2xl border border-brand-border bg-white p-5 text-sm text-brand-text/75 shadow-2xs"
        >
          Loading responses...
        </p>
      )}

      {status === "error" && (
        <div className="space-y-3 rounded-2xl border border-brand-border bg-white p-5 shadow-2xs">
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
          <button
            type="button"
            onClick={retry}
            className={secondaryControlStyle}
          >
            Retry
          </button>
        </div>
      )}

      {status === "ready" && queue.items.length === 0 && (
        <p className="rounded-2xl border border-brand-border bg-white p-6 text-sm text-brand-text/75 shadow-2xs">
          No written responses are waiting for review.
        </p>
      )}

      {status === "ready" && queue.items.length > 0 && (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {queue.items.map((item) => (
            <GradingQueueCard
              key={`${item.attempt_id}:${item.question_version_id}`}
              item={item}
            />
          ))}
        </ul>
      )}
    </section>
  );
}