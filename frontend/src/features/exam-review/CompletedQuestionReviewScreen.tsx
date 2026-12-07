"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import PageHeader from "@/components/layouts/PageHeader";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/AuthProvider";
import { ApiError } from "@/lib/api-client";
import SaveQuestionControl from "@/features/answer-journal/SaveQuestionControl";
import { journalReturnHref, withJournalReturn } from "@/lib/journal";
import { getCompletedExamReview } from "@/lib/exam-review";
import {
  getCompletedQuestionReview,
  questionReviewHref,
  reviewNeighbors,
} from "@/lib/exam-question-review";
import type { CompletedQuestionReview } from "@/types/exam-question-review.types";
import AiFeedbackPanel from "@/features/ai-feedback/AiFeedbackPanel";
import CompletedQuestionContent from "./CompletedQuestionContent";
import QuestionReviewStatus from "./QuestionReviewStatus";

interface Props {
  attemptId: string;
  questionVersionId: string;
  accessToken: string;
  returnToJournal?: boolean;
  journalOffset?: number;
}

type Result =
  | { status: "loading" }
  | {
      status: "success";
      detail: CompletedQuestionReview;
      neighbors: ReturnType<typeof reviewNeighbors>;
    }
  | { status: "error"; message: string; retryable: boolean };

type State = Props & { retry: number; result: Result };

function errorResult(error: unknown): Result {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return {
        status: "error",
        message: "Your session has expired. Please sign in again.",
        retryable: false,
      };
    }
    if (error.status === 403 || error.status === 404 || error.status === 422) {
      return {
        status: "error",
        message: "This question review is unavailable.",
        retryable: false,
      };
    }
    if (error.status === 409) {
      return {
        status: "error",
        message:
          "This question cannot be reviewed. Make sure the exam is completed.",
        retryable: false,
      };
    }
  }
  return {
    status: "error",
    message: "Unable to load question review. Please try again.",
    retryable: true,
  };
}

const navButtonStyle =
  "inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-semibold text-brand-primary shadow-2xs transition-colors hover:bg-brand-surface/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary";

export default function CompletedQuestionReviewScreen({
  attemptId,
  questionVersionId,
  accessToken,
  returnToJournal = false,
  journalOffset = 0,
}: Props) {
  const { logout } = useAuth();
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<State | null>(null);

  const result: Result =
    state?.attemptId === attemptId &&
    state.questionVersionId === questionVersionId &&
    state.accessToken === accessToken &&
    state.retry === retry
      ? state.result
      : { status: "loading" };

  const reviewHref = `/exams/${encodeURIComponent(attemptId)}/review`;
  const backHref = returnToJournal
    ? journalReturnHref(journalOffset)
    : reviewHref;

  const detailHref = (versionId: string) => {
    const href = questionReviewHref(attemptId, versionId);
    return returnToJournal ? withJournalReturn(href, journalOffset) : href;
  };

  useEffect(() => {
    const controller = new AbortController();
    const scope = { attemptId, questionVersionId, accessToken, retry };

    const load = async () => {
      try {
        const detail = await getCompletedQuestionReview(
          attemptId,
          questionVersionId,
          accessToken,
          controller.signal,
        );
        if (controller.signal.aborted) return;

        const list = await getCompletedExamReview(
          attemptId,
          accessToken,
          controller.signal,
        );
        if (controller.signal.aborted) return;

        const neighbors = reviewNeighbors(detail, list.questions);
        setState({
          ...scope,
          result: { status: "success", detail, neighbors },
        });
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        setState({ ...scope, result: errorResult(error) });
        if (error instanceof ApiError && error.status === 401) logout();
      }
    };

    void load();
    return () => controller.abort();
  }, [attemptId, questionVersionId, accessToken, retry, logout]);

  return (
    <div className="min-w-0 space-y-6">
      <div className="space-y-3">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
          {returnToJournal ? "Back to journal" : "Back to questions"}
        </Link>

        <div className="relative">
          <PageHeader
            title={
              result.status === "success"
                ? `Question ${result.detail.position} of ${result.detail.question_count}`
                : "Question review"
            }
          />
          {result.status === "success" && (
            <div className="mt-2 sm:absolute sm:top-1/2 sm:right-6 sm:mt-0 sm:-translate-y-1/2">
              <QuestionReviewStatus status={result.detail.question_status} />
            </div>
          )}
        </div>
      </div>

      {result.status === "loading" ? (
        <p
          role="status"
          className="rounded-2xl border border-brand-border bg-white p-5 text-sm text-brand-text/75 shadow-2xs"
        >
          Loading question review...
        </p>
      ) : result.status === "error" ? (
        <section className="space-y-4 rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6">
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {result.message}
          </p>
          {result.retryable && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 rounded-xl"
              onClick={() => setRetry((count) => count + 1)}
            >
              Retry loading question
            </Button>
          )}
        </section>
      ) : (
        <>
          <SaveQuestionControl
            attemptId={attemptId}
            questionVersionId={questionVersionId}
            accessToken={accessToken}
          />

          <CompletedQuestionContent
            key={result.detail.question_version_id}
            detail={result.detail}
          />

          {result.detail.question_type === "short_answer" &&
            result.detail.submitted_response?.is_submitted && (
              <AiFeedbackPanel
                audience="learner"
                attemptId={attemptId}
                questionId={result.detail.question_version_id}
                token={accessToken}
              />
            )}

          <nav
            aria-label="Review question navigation"
            className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2"
          >
            {result.neighbors.previous ? (
              <Link
                prefetch={false}
                href={detailHref(result.neighbors.previous.question_version_id)}
                className={navButtonStyle}
              >
                <ChevronLeft aria-hidden="true" className="size-4 shrink-0" />
                Previous question
              </Link>
            ) : (
              <span className="flex min-h-11 items-center justify-center rounded-xl border border-brand-border bg-white/60 p-2 text-sm text-brand-text/55">
                First question
              </span>
            )}

            {result.neighbors.next ? (
              <Link
                prefetch={false}
                href={detailHref(result.neighbors.next.question_version_id)}
                className={navButtonStyle}
              >
                Next question
                <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
              </Link>
            ) : (
              <Link href={reviewHref} className={navButtonStyle}>
                Back to question list
              </Link>
            )}
          </nav>
        </>
      )}
    </div>
  );
}
