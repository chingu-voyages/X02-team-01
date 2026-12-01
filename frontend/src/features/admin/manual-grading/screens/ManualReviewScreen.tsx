"use client";

import Link from "next/link";
import { ArrowLeft, Sparkles } from "lucide-react";

import PageHeader from "@/shared/components/layouts/PageHeader";

import GradeSubmissionForm from "../components/GradeSubmissionForm";
import GradingHistorySection from "../components/GradingHistorySection";
import ResponseRubricPanel from "../components/ResponseRubricPanel";
import {
  responseTypeLabel,
  secondaryControlStyle,
} from "@/features/admin/manual-grading/utils/manual-grading-ui";
import { useManualReview } from "@/features/admin/manual-grading/hooks/useManualReview";

interface ManualReviewScreenProps {
  attemptId: string;
  questionVersionId: string;
}

export default function ManualReviewScreen({
  attemptId,
  questionVersionId,
}: ManualReviewScreenProps) {
  const {
    ready,
    canReview,
    state,
    submitting,
    submitError,
    success,
    retry,
    recordGrade,
  } = useManualReview(attemptId, questionVersionId);

  if (!ready) {
    return <p role="status">Checking session...</p>;
  }

  if (!canReview) {
    return (
      <p role="alert">
        Only administrators and contributors can review written responses.
      </p>
    );
  }

  if (state.status === "loading") {
    return <p role="status">Loading response...</p>;
  }

  if (state.status === "error") {
    return (
      <div className="mx-auto max-w-5xl space-y-3 rounded-2xl border border-brand-border bg-white p-5 shadow-2xs">
        <p role="alert" className="text-sm text-red-700">
          {state.message}
        </p>
        <button type="button" onClick={retry} className={secondaryControlStyle}>
          Retry
        </button>
      </div>
    );
  }

  const detail = state.data;

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <div className="space-y-3">
        <Link
          href="/admin/manual-grading"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to grading queue
        </Link>

        <PageHeader
          title="Review written response"
          subtitle={`${responseTypeLabel[detail.response_type]} · Maximum score ${detail.max_points}`}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <ResponseRubricPanel detail={detail} />

        <div className="space-y-4">
          <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6">
            <h2 className="flex items-center gap-2 text-sm font-bold text-brand-text">
              <Sparkles
                aria-hidden="true"
                className="size-4 shrink-0 text-brand-primary"
              />
              <span>{detail.provisional_ai_feedback.label}</span>
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-brand-text/75">
              {detail.provisional_ai_feedback.available
                ? detail.provisional_ai_feedback.content
                : "No provisional AI feedback is available. It is never treated as a final grade."}
            </p>
          </div>

          <GradeSubmissionForm
            detail={detail}
            submitting={submitting}
            submitError={submitError}
            success={success}
            onSubmitGrade={recordGrade}
          />
        </div>
      </div>

      <GradingHistorySection history={detail.history} />
    </section>
  );
}
