"use client";

import type { RefObject } from "react";
import { CheckCircle2, ChevronRight, RefreshCw, Search } from "lucide-react";

import type { AdminPracticeExam } from "@/features/admin/exam-management/types/admin-practice-exam-api.types";
import { ErrorNotice } from "./ExamFeedbackAlerts";
import {
  statusLabel,
  statusStyle,
  type ActionProblem,
  type StatusFilter,
} from "@/features/admin/exam-management/utils/exam-management-utils";

interface PracticeExamListPanelProps {
  exams: AdminPracticeExam[];
  filteredExams: AdminPracticeExam[];
  selectedExamId: string | null;
  statusFilter: StatusFilter;
  search: string;
  mobilePanel: "list" | "details";
  controlsLocked: boolean;
  refreshing: boolean;
  deletionNotice: string;
  actionError: ActionProblem | null;
  listHeadingRef: RefObject<HTMLHeadingElement | null>;
  actionErrorRef: RefObject<HTMLDivElement | null>;
  onRefresh: () => void;
  onSearchChange: (value: string) => void;
  onStatusFilterChange: (filter: StatusFilter) => void;
  onSelectExam: (examId: string) => void;
}

export default function PracticeExamListPanel({
  exams,
  filteredExams,
  selectedExamId,
  statusFilter,
  search,
  mobilePanel,
  controlsLocked,
  refreshing,
  deletionNotice,
  actionError,
  listHeadingRef,
  actionErrorRef,
  onRefresh,
  onSearchChange,
  onStatusFilterChange,
  onSelectExam,
}: PracticeExamListPanelProps) {
  return (
    <section
      aria-labelledby="exam-list-heading"
      className={`${
        mobilePanel === "details" ? "hidden xl:block" : "block"
      } min-w-0 rounded-2xl border border-brand-border bg-white p-4 shadow-2xs sm:p-5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          ref={listHeadingRef}
          tabIndex={-1}
          id="exam-list-heading"
          className="min-w-0 scroll-mt-24 text-base font-bold text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 sm:text-lg"
        >
          All practice exams
        </h2>

        <button
          type="button"
          disabled={controlsLocked}
          onClick={onRefresh}
          aria-label="Refresh exam list"
          className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 py-1.5 text-xs font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw
            className={`size-3.5 text-brand-primary ${
              refreshing ? "animate-spin" : ""
            }`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      </div>

      {deletionNotice && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/90 p-3.5 text-sm text-emerald-950"
        >
          <CheckCircle2
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-emerald-700"
          />
          <p className="min-w-0 font-medium wrap-anywhere">{deletionNotice}</p>
        </div>
      )}

      {actionError?.area === "list" && (
        <div
          ref={actionErrorRef}
          tabIndex={-1}
          className="mt-3 scroll-mt-24 outline-offset-2 focus-visible:outline-2"
        >
          <ErrorNotice
            title={actionError.title}
            message={actionError.message}
          />
        </div>
      )}

      <div className="relative mt-4">
        <label htmlFor="exam-search" className="sr-only">
          Search practice exams
        </label>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-brand-text/45"
        />
        <input
          id="exam-search"
          disabled={controlsLocked}
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search exams, certifications, categories"
          className="min-h-11 w-full min-w-0 rounded-xl border border-brand-border bg-brand-surface/35 py-2 pr-3.5 pl-10 text-base text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:opacity-60 sm:text-sm"
        />
      </div>

      <div
        className="mt-3 flex flex-wrap gap-1.5"
        role="group"
        aria-label="Filter by status"
      >
        {(["all", "draft", "published", "unpublished"] as const).map(
          (filter) => (
            <button
              key={filter}
              type="button"
              disabled={controlsLocked}
              aria-pressed={statusFilter === filter}
              onClick={() => onStatusFilterChange(filter)}
              className={`min-h-9 cursor-pointer rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
                statusFilter === filter
                  ? "bg-brand-primary text-white shadow-2xs"
                  : "border border-brand-border bg-brand-surface/50 text-brand-text/80 hover:border-brand-primary/50 hover:bg-brand-surface"
              }`}
            >
              {filter === "all" ? "All" : statusLabel(filter)}
            </button>
          ),
        )}
      </div>

      {filteredExams.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-brand-border bg-brand-surface/35 px-4 py-8 text-center text-sm text-brand-text/65">
          {exams.length === 0
            ? "No practice exams yet. Create a Draft to get started."
            : "No practice exams match these filters."}
        </div>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {filteredExams.map((exam) => {
            const isSelected = selectedExamId === exam.id;

            return (
              <li key={exam.id}>
                <button
                  type="button"
                  onClick={() => onSelectExam(exam.id)}
                  disabled={controlsLocked}
                  aria-current={isSelected ? "true" : undefined}
                  aria-label={`Manage ${exam.name}`}
                  className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border p-4 text-left transition-colors focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 ${
                    isSelected
                      ? "border-brand-primary bg-brand-surface/80 shadow-2xs"
                      : "border-brand-border bg-white hover:border-brand-primary/50 hover:bg-brand-surface/35"
                  }`}
                >
                  <span className="min-w-0 space-y-2">
                    <span className="block text-sm font-bold text-brand-text wrap-anywhere">
                      {exam.name}
                    </span>
                    <span className="block text-xs text-brand-text/65 wrap-anywhere">
                      {exam.certification_name} · {exam.category_name}
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${statusStyle(
                          exam.status,
                        )}`}
                      >
                        {statusLabel(exam.status)}
                      </span>
                      <span className="text-xs font-medium text-brand-text/65">
                        {exam.question_count ?? "—"} questions
                      </span>
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className={`size-4 shrink-0 ${
                      isSelected ? "text-brand-primary" : "text-brand-text/45"
                    }`}
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
