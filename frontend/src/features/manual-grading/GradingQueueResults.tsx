"use client";

import { useId, useMemo, useState } from "react";
import { RefreshCw, Search } from "lucide-react";

import { secondaryControlStyle } from "@/lib/manual-grading-ui";
import type { PendingManualResponse } from "@/types/exam-api.types";
import GradingQueueCard from "./GradingQueueCard";
import GradingQueueSummary from "./GradingQueueSummary";
import {
  defaultQueueViewFilters,
  filterQueue,
  queueExamOptions,
  type QueueFeedbackFilter,
  type QueueSort,
} from "./grading-queue-filters";

const controlStyle = "min-h-11 w-full min-w-0 rounded-xl border border-brand-border bg-white px-3 py-2 text-sm text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary";
const labelStyle = "block min-w-0 space-y-1 text-sm font-medium text-brand-text";

interface Props {
  items: PendingManualResponse[];
  canSeeAiScore?: boolean;
  typeFiltered: boolean;
  resetType: () => void;
  refresh: () => void;
}

export default function GradingQueueResults({ items, canSeeAiScore = false, typeFiltered, resetType, refresh }: Props) {
  const filterId = useId();
  const [filters, setFilters] = useState(defaultQueueViewFilters);
  const exams = useMemo(() => queueExamOptions(items), [items]);
  const visible = useMemo(() => filterQueue(items, filters), [items, filters]);
  const hasFilters = typeFiltered || filters.search !== "" || filters.exam !== "" ||
    filters.feedback !== "all" || filters.sort !== "newest";

  function reset() {
    setFilters(defaultQueueViewFilters);
    if (typeFiltered) resetType();
  }

  return (
    <div className="min-w-0 space-y-4">
      <GradingQueueSummary items={items} />
      <div className="space-y-3 rounded-2xl border border-brand-border bg-white p-4 shadow-2xs sm:p-5">
        <label className={labelStyle}>
          Search responses
          <span className="relative block">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-brand-text/60" />
            <input
              type="search"
              value={filters.search}
              onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
              placeholder="Question, learner, exam or certification..."
              className={`${controlStyle} pl-9`}
            />
          </span>
        </label>
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
          <div className={labelStyle}>
            <label className="block" htmlFor={`${filterId}-exam`}>Exam</label>
            <select id={`${filterId}-exam`} className={controlStyle} value={filters.exam}
              onChange={(event) => setFilters((current) => ({ ...current, exam: event.target.value }))}>
              <option value="">All exams</option>
              {exams.map((exam) => <option key={exam.value} value={exam.value}>{exam.label}</option>)}
            </select>
          </div>
          <div className={labelStyle}>
            <label className="block" htmlFor={`${filterId}-feedback`}>AI feedback status</label>
            <select id={`${filterId}-feedback`} className={controlStyle} value={filters.feedback}
              onChange={(event) => setFilters((current) => ({ ...current, feedback: event.target.value as QueueFeedbackFilter }))}>
              <option value="all">All feedback states</option>
              <option value="ready">AI feedback ready</option>
              <option value="waiting">Awaiting AI feedback</option>
              <option value="manual">Manual review only</option>
              <option value="withheld">Feedback withheld</option>
              <option value="unknown">Status unavailable</option>
            </select>
          </div>
          <div className={labelStyle}>
            <label className="block" htmlFor={`${filterId}-sort`}>Sort by</label>
            <select id={`${filterId}-sort`} className={controlStyle} value={filters.sort}
              onChange={(event) => setFilters((current) => ({ ...current, sort: event.target.value as QueueSort }))}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="text-sm text-brand-text/75">
            Showing {visible.length} of {items.length} responses
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={reset} disabled={!hasFilters} className={secondaryControlStyle}>Reset filters</button>
            <button type="button" onClick={refresh} className={secondaryControlStyle}>
              <RefreshCw aria-hidden="true" className="size-4" /> Refresh
            </button>
          </div>
        </div>
      </div>
      {visible.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-brand-border bg-white p-6 text-sm text-brand-text/75 shadow-2xs">
          <p>{items.length === 0 && !hasFilters ? "No written responses are waiting for review." : "No responses match your filters."}</p>
          {hasFilters && <button type="button" onClick={reset} className={secondaryControlStyle}>Show all responses</button>}
        </div>
      ) : (
        <ul className="space-y-3">
          {visible.map((item) => (
            <GradingQueueCard
              key={`${item.attempt_id}:${item.question_version_id}`}
              item={item}
              canSeeAiScore={canSeeAiScore}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
