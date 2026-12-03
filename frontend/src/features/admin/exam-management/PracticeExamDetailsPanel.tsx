"use client";

import type { RefObject } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";

import { savedQuestionMixSummary } from "@/lib/exam-question-mix";
import type { AdminCertification } from "@/types/admin-catalog-api.types";
import type { AdminPracticeExam } from "@/types/admin-practice-exam-api.types";
import { ErrorNotice } from "./ExamFeedbackAlerts";
import {
  statusLabel,
  statusStyle,
  type ActionProblem,
  type ExamAction,
} from "@/lib/exam-management-utils";

interface PracticeExamDetailsPanelProps {
  selectedExam: AdminPracticeExam | null;
  selectedCertification?: AdminCertification;
  selectedExamProtected: boolean;
  mobilePanel: "list" | "details";
  controlsLocked: boolean;
  refreshing: boolean;
  successMessage: { examId: string; message: string } | null;
  actionError: ActionProblem | null;
  detailsHeadingRef: RefObject<HTMLHeadingElement | null>;
  actionErrorRef: RefObject<HTMLDivElement | null>;
  deleteTriggerRef: RefObject<HTMLButtonElement | null>;
  onBackToList: () => void;
  onOpenEdit: (exam: AdminPracticeExam, trigger: HTMLButtonElement) => void;
  onRefreshReadiness: () => void;
  onRequestAction: (examId: string, action: ExamAction) => void;
  onRequestDeletion: (exam: AdminPracticeExam) => void;
  onRefreshAfterDeletionIssue: () => void;
}

export default function PracticeExamDetailsPanel({
  selectedExam,
  selectedCertification,
  selectedExamProtected,
  mobilePanel,
  controlsLocked,
  refreshing,
  successMessage,
  actionError,
  detailsHeadingRef,
  actionErrorRef,
  deleteTriggerRef,
  onBackToList,
  onOpenEdit,
  onRefreshReadiness,
  onRequestAction,
  onRequestDeletion,
  onRefreshAfterDeletionIssue,
}: PracticeExamDetailsPanelProps) {
  return (
    <section
      aria-labelledby="exam-details-heading"
      className={`${
        mobilePanel === "list" ? "hidden xl:block" : "block"
      } min-w-0 rounded-2xl border border-brand-border bg-white p-4 shadow-2xs sm:p-6`}
    >
      <button
        type="button"
        onClick={onBackToList}
        disabled={controlsLocked}
        className="mb-4 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-sm font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:opacity-50 xl:hidden"
      >
        <ArrowLeft
          className="size-4 shrink-0 text-brand-primary"
          aria-hidden="true"
        />
        <span>Back to exam list</span>
      </button>

      {selectedExam ? (
        <div className="space-y-5">
          {/* Header Row */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-brand-border pb-4">
            <div className="min-w-0">
              <h2
                ref={detailsHeadingRef}
                tabIndex={-1}
                id="exam-details-heading"
                className="scroll-mt-24 text-lg font-bold text-brand-text wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 sm:text-xl"
              >
                {selectedExam.name}
              </h2>
              <p className="mt-1 text-xs text-brand-text/65">
                Exam details and publication readiness
              </p>
            </div>

            <span
              className={`rounded-full border px-3 py-1 text-xs font-bold ${statusStyle(
                selectedExam.status,
              )}`}
            >
              {statusLabel(selectedExam.status)}
            </span>
          </div>

          {successMessage?.examId === selectedExam.id && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/90 p-3.5 text-sm text-emerald-950"
            >
              <CheckCircle2
                className="mt-0.5 size-5 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
              <div className="min-w-0 font-medium wrap-anywhere">
                {successMessage.message}
              </div>
            </div>
          )}

          {/* Configuration Summary Card */}
          <div className="rounded-xl border border-brand-border bg-brand-surface/40 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-brand-text">
                Configuration
              </h3>

              {selectedExam.status !== "published" && (
                <button
                  type="button"
                  disabled={controlsLocked}
                  onClick={(event) =>
                    onOpenEdit(selectedExam, event.currentTarget)
                  }
                  className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-xs font-semibold text-brand-text shadow-2xs transition-colors hover:border-brand-primary/60 hover:bg-brand-surface focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:text-sm"
                >
                  <Pencil
                    aria-hidden="true"
                    className="size-3.5 text-brand-primary"
                  />
                  <span>Edit exam</span>
                </button>
              )}
            </div>

            {selectedExam.status === "published" && (
              <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-brand-accent/40 bg-brand-accent-tint/65 px-3.5 py-2.5 text-xs font-medium text-amber-950">
                <Lock
                  aria-hidden="true"
                  className="mt-0.5 size-3.5 shrink-0 text-amber-900"
                />
                <p>
                  Unpublish the exam before editing its question count or mix.
                </p>
              </div>
            )}

            <dl className="mt-3 divide-y divide-brand-border/80 border-t border-brand-border/80 text-sm">
              <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[12.5rem_minmax(0,1fr)] sm:items-baseline sm:gap-4">
                <dt className="text-xs font-medium text-brand-text/65 sm:text-sm">
                  Certification
                </dt>
                <dd className="min-w-0 font-semibold text-brand-text wrap-anywhere">
                  {selectedExam.certification_name}
                </dd>
              </div>

              <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[12.5rem_minmax(0,1fr)] sm:items-baseline sm:gap-4">
                <dt className="text-xs font-medium text-brand-text/65 sm:text-sm">
                  Category
                </dt>
                <dd className="min-w-0 font-semibold text-brand-text wrap-anywhere">
                  {selectedExam.category_name}
                </dd>
              </div>

              <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[12.5rem_minmax(0,1fr)] sm:items-baseline sm:gap-4">
                <dt className="text-xs font-medium text-brand-text/65 sm:text-sm">
                  Question count
                </dt>
                <dd className="min-w-0 font-semibold text-brand-text wrap-anywhere">
                  {selectedExam.question_count ?? "Not configured"}
                </dd>
              </div>

              <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[12.5rem_minmax(0,1fr)] sm:items-baseline sm:gap-4">
                <dt className="text-xs font-medium text-brand-text/65 sm:text-sm">
                  Question mix
                </dt>
                <dd className="min-w-0 font-semibold text-brand-text wrap-anywhere">
                  {savedQuestionMixSummary(selectedExam)}
                </dd>
              </div>

              <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[12.5rem_minmax(0,1fr)] sm:items-baseline sm:gap-4">
                <dt className="text-xs font-medium text-brand-text/65 sm:text-sm">
                  Passing threshold
                </dt>
                <dd className="min-w-0 font-semibold text-brand-text wrap-anywhere">
                  {selectedCertification?.passing_threshold_pct === null ||
                  selectedCertification?.passing_threshold_pct === undefined
                    ? "Not configured"
                    : `${selectedCertification.passing_threshold_pct}%`}
                </dd>
              </div>

              <div className="grid grid-cols-1 gap-1 pt-2.5 sm:grid-cols-[12.5rem_minmax(0,1fr)] sm:items-baseline sm:gap-4">
                <dt className="text-xs font-medium text-brand-text/65 sm:text-sm">
                  Eligible published questions
                </dt>
                <dd className="min-w-0 font-semibold text-brand-text wrap-anywhere">
                  {selectedExam.readiness.eligible_question_count}
                </dd>
              </div>
            </dl>
          </div>

          {/* Publication Readiness Card */}
          <div className="rounded-xl border border-brand-border bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-brand-text">
                Publication readiness
              </h3>

              <button
                type="button"
                disabled={controlsLocked}
                onClick={onRefreshReadiness}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-xs font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`size-3.5 text-brand-primary ${
                    refreshing ? "animate-spin" : ""
                  }`}
                />
                <span>Recheck readiness</span>
              </button>
            </div>

            {selectedExam.readiness.ready ? (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/75 p-3.5 text-sm text-emerald-950">
                <CheckCircle2
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-emerald-700"
                />
                <p>
                  Ready to publish. The required configuration and eligible
                  question pool are valid.
                </p>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/75 p-3.5">
                <p className="flex items-center gap-2 text-sm font-semibold text-amber-950">
                  <AlertCircle
                    aria-hidden="true"
                    className="size-4 shrink-0 text-amber-800"
                  />
                  <span>Requirements not met</span>
                </p>
                <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-sm text-amber-950/90">
                  {selectedExam.readiness.issues.map((issue) => (
                    <li key={issue.code}>{issue.message}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {actionError?.area === "details" && (
            <div
              ref={actionErrorRef}
              tabIndex={-1}
              className="scroll-mt-24 outline-offset-2 focus-visible:outline-2"
            >
              <ErrorNotice
                title={actionError.title}
                message={actionError.message}
              />
            </div>
          )}

          {/* Publish / Unpublish Action */}
          {selectedExam.status === "published" ? (
            <div className="space-y-2">
              <p className="text-xs text-brand-text/65">
                This exam is visible and startable by learners while available.
              </p>
              <button
                type="button"
                disabled={controlsLocked || (actionError?.area === "details" && actionError.refreshList)}
                onClick={() => onRequestAction(selectedExam.id, "unpublish")}
                className="min-h-11 w-full cursor-pointer rounded-xl bg-brand-primary px-4 py-3 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark disabled:opacity-50"
              >
                Unpublish exam
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                disabled={!selectedExam.readiness.ready || controlsLocked || (actionError?.area === "details" && actionError.refreshList)}
                onClick={() => onRequestAction(selectedExam.id, "publish")}
                className="min-h-11 w-full cursor-pointer rounded-xl bg-brand-primary px-4 py-3 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark disabled:cursor-not-allowed disabled:opacity-45"
              >
                Publish exam
              </button>
              {!selectedExam.readiness.ready && (
                <p className="text-xs text-brand-text/65">
                  Resolve the requirements above before publishing.
                </p>
              )}
            </div>
          )}

          <p className="text-xs leading-5 text-brand-text/65">
            Unpublishing blocks new attempts. Attempts already started can
            finish and previously completed results remain intact.
          </p>

          {/* Delete Practice Exam Section */}
          <section
            aria-labelledby="exam-delete-heading"
            className="min-w-0 space-y-3 border-t border-brand-border pt-5"
          >
            <h3
              id="exam-delete-heading"
              className="text-sm font-bold text-brand-text"
            >
              Delete practice exam
            </h3>

            <p
              id="exam-delete-help"
              className="text-xs leading-5 text-brand-text/65 sm:text-sm"
            >
              {selectedExamProtected
                ? "Learner history is protected. Keep this exam unpublished instead of deleting it."
                : selectedExam.status === "published"
                  ? "Unpublish this exam before deleting it."
                  : "Permanently remove this exam configuration. Exams with existing learner attempts cannot be deleted."}
            </p>

            {selectedExamProtected && (
              <p className="flex items-start gap-2 rounded-xl border border-brand-secondary bg-brand-surface p-3.5 text-sm font-medium text-brand-text">
                <ShieldCheck
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-brand-primary"
                />
                <span>Protected learner history</span>
              </p>
            )}

            {actionError?.area === "delete" &&
              actionError.examId === selectedExam.id && (
                <div
                  ref={actionErrorRef}
                  tabIndex={-1}
                  className="space-y-2.5 scroll-mt-24 outline-offset-2 focus-visible:outline-2"
                >
                  <ErrorNotice
                    title={actionError.title}
                    message={actionError.message}
                  />
                  {actionError.refreshList && (
                    <button
                      type="button"
                      disabled={controlsLocked}
                      onClick={onRefreshAfterDeletionIssue}
                      className="min-h-10 w-full cursor-pointer rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:opacity-50 sm:w-auto"
                    >
                      Refresh exams
                    </button>
                  )}
                </div>
              )}

            <button
              ref={deleteTriggerRef}
              type="button"
              aria-describedby="exam-delete-help"
              disabled={
                controlsLocked ||
                selectedExam.status === "published" ||
                selectedExamProtected ||
                (actionError?.area === "delete" &&
                  actionError.examId === selectedExam.id &&
                  actionError.refreshList)
              }
              onClick={() => onRequestDeletion(selectedExam)}
              className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 transition-colors hover:border-red-300 hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              <Trash2 className="size-4 shrink-0" aria-hidden="true" />
              <span>Delete exam</span>
            </button>
          </section>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-brand-border bg-brand-surface/35 px-6 py-10 text-center">
          <h2
            ref={detailsHeadingRef}
            tabIndex={-1}
            id="exam-details-heading"
            className="scroll-mt-24 text-lg font-bold text-brand-text"
          >
            Exam details
          </h2>
          <p className="mt-2 text-sm text-brand-text/65">
            Select an exam to inspect its configuration and readiness.
          </p>
        </div>
      )}
    </section>
  );
}
