"use client";

import { useId } from "react";
import { reviewStatuses, type ReviewStatus } from "@/types/exam-review.types";
import { statusInfo } from "./QuestionReviewStatus";

export type ReviewStatusFilter = ReviewStatus | "all";

interface QuestionReviewControlsProps {
  questions: readonly { status: ReviewStatus }[];
  filter: ReviewStatusFilter;
  onFilterChange: (filter: ReviewStatusFilter) => void;
  headingId: string;
  heading?: string;
}

/** Shared summary and filter controls; the parent owns the visible question list. */
export default function QuestionReviewControls({
  questions,
  filter,
  onFilterChange,
  headingId,
  heading = "Questions",
}: QuestionReviewControlsProps) {
  const filterId = useId();
  const visibleCount = filter === "all"
    ? questions.length
    : questions.filter((question) => question.status === filter).length;

  return (
    <>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {reviewStatuses.map((status) => (
          <div key={status} className="min-w-0 rounded-xl border border-brand-border bg-white p-3">
            <dt className="wrap-break-word text-sm text-brand-text/80">{statusInfo[status].label}</dt>
            <dd className="mt-1 text-xl font-bold tabular-nums">{questions.filter((question) => question.status === status).length}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id={headingId} className="text-lg font-bold">{heading}</h2>
          <p role="status" className="mt-1 text-sm text-brand-text/80">
            Showing {visibleCount} of {questions.length} questions
          </p>
        </div>
        <div className="min-w-0 space-y-1">
          <label htmlFor={filterId} className="block text-sm font-semibold">Filter by status</label>
          <select
            id={filterId}
            value={filter}
            onChange={(event) => onFilterChange(event.target.value as ReviewStatusFilter)}
            className="min-h-11 w-full max-w-full rounded-xl border border-brand-border bg-white px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary sm:w-52"
          >
            <option value="all">All questions</option>
            {reviewStatuses.map((status) => (
              <option key={status} value={status}>{statusInfo[status].label}</option>
            ))}
          </select>
        </div>
      </div>
    </>
  );
}
