"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Info,
  MessageSquareText,
  Sparkles,
  XCircle,
} from "lucide-react";

import { questionReviewHref } from "@/lib/exam-question-review";
import { reviewUuidPattern } from "@/lib/exam-review";
import { Button } from "@/components/ui/button";
import QuestionReviewControls, { type ReviewStatusFilter } from "@/features/exam-review/QuestionReviewControls";
import type { ReviewQuestion } from "@/types/exam-review.types";
import type { QuestionResult } from "@/types/exam-api.types";
import { buildQuestionBreakdown, resultReviewStatus, type BreakdownQuestion } from "./question-breakdown";

interface QuestionResultsListProps {
  questions: QuestionResult[];
  reviewAttemptId?: string;
  reviewQuestions?: ReviewQuestion[] | null;
  questionCount?: number;
}

type OutcomeTone = "full" | "partial" | "zero" | "pending" | "unavailable";

const outcomeLabels: Record<OutcomeTone, string> = {
  full: "Correct",
  partial: "Partial credit",
  zero: "Incorrect",
  pending: "Awaiting manual review",
  unavailable: "Not graded",
};

function getOutcomeTone(question: BreakdownQuestion): OutcomeTone {
  if (question.status === "pending_manual_grading") return "pending";
  if (question.points_earned === null || question.max_points === null || question.status === "unavailable") return "unavailable";
  if (question.points_earned >= question.max_points && question.max_points > 0) {
    return "full";
  }
  if (question.points_earned > 0) return "partial";
  return "zero";
}

const cardToneStyles: Record<
  OutcomeTone,
  {
    card: string;
    header: string;
    badge: string;
    scorePill: string;
  }
> = {
  full: {
    card: "border-emerald-200/90 border-l-4 border-l-emerald-600",
    header: "border-emerald-100 bg-emerald-50/65",
    badge: "border-emerald-200 bg-white text-emerald-800",
    scorePill: "border-emerald-200 bg-emerald-100/80 text-emerald-900",
  },
  partial: {
    card: "border-amber-200/90 border-l-4 border-l-amber-500",
    header: "border-amber-100 bg-amber-50/65",
    badge: "border-amber-200 bg-white text-amber-900",
    scorePill: "border-amber-200 bg-amber-100/80 text-amber-950",
  },
  zero: {
    card: "border-rose-200/90 border-l-4 border-l-rose-500",
    header: "border-rose-100 bg-rose-50/65",
    badge: "border-rose-200 bg-white text-rose-800",
    scorePill: "border-rose-200 bg-rose-100/80 text-rose-900",
  },
  pending: {
    card: "border-brand-accent/45 border-l-4 border-l-brand-accent",
    header: "border-brand-accent/25 bg-brand-accent-tint/65",
    badge: "border-brand-accent/45 bg-white text-amber-950",
    scorePill: "",
  },
  unavailable: {
    card: "border-brand-border border-l-4 border-l-brand-secondary",
    header: "border-brand-border/80 bg-brand-surface/70",
    badge: "border-brand-border bg-white text-brand-text/75",
    scorePill: "",
  },
};

function OutcomeStatusIcon({ tone }: { tone: OutcomeTone }) {
  if (tone === "full") {
    return (
      <CheckCircle2
        aria-hidden="true"
        className="size-3.5 shrink-0 text-emerald-600"
      />
    );
  }
  if (tone === "partial") {
    return (
      <Sparkles
        aria-hidden="true"
        className="size-3.5 shrink-0 text-amber-600"
      />
    );
  }
  if (tone === "zero") {
    return (
      <XCircle aria-hidden="true" className="size-3.5 shrink-0 text-rose-600" />
    );
  }
  if (tone === "pending") {
    return (
      <Clock aria-hidden="true" className="size-3.5 shrink-0 text-amber-800" />
    );
  }
  return (
    <Info
      aria-hidden="true"
      className="size-3.5 shrink-0 text-brand-text/60"
    />
  );
}

export default function QuestionResultsList({
  questions: recordedQuestions,
  reviewAttemptId,
  reviewQuestions,
  questionCount,
}: QuestionResultsListProps) {
  const [filter, setFilter] = useState<ReviewStatusFilter>("all");
  const reviewEnabled = Boolean(reviewAttemptId && reviewUuidPattern.test(reviewAttemptId));
  const { questions, complete } = buildQuestionBreakdown(recordedQuestions, reviewAttemptId, reviewQuestions, questionCount);
  const statuses = questions.map((question) => ({ status: resultReviewStatus(question) }));
  const visibleQuestions = !reviewEnabled || filter === "all"
    ? questions
    : questions.filter((question) => resultReviewStatus(question) === filter);

  const breakdownRef = useRef<HTMLElement>(null);
  const hasQuestions = questions.length > 0;

  // A legacy redirect may reach the results route before its async data.
  // Restore the fragment target only after the actual section is mounted.
  useEffect(() => {
    if (!hasQuestions || window.location.hash !== "#question-breakdown") return;
    const section = breakdownRef.current;
    if (!section) return;
    section.focus({ preventScroll: true });
    section.scrollIntoView?.({ block: "start" });
  }, [hasQuestions, reviewAttemptId]);

  if (!hasQuestions) return null;

  return (
    <section
      id="question-breakdown"
      ref={breakdownRef}
      tabIndex={-1}
      aria-labelledby="question-results-heading"
      className="min-w-0 scroll-mt-6 overflow-hidden rounded-2xl border border-brand-border bg-white shadow-2xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
    >
      <div className="flex items-center gap-3 border-b border-brand-border bg-brand-surface/55 px-5 py-4 sm:px-6">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-primary text-white shadow-2xs">
          <ClipboardCheck aria-hidden="true" className="size-5" />
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
            Attempt Review
          </p>
          <h2
            id="question-results-heading"
            className="text-lg font-bold text-brand-text sm:text-xl"
          >
            Question breakdown
          </h2>
        </div>
      </div>

      {reviewEnabled && (
        <div className="min-w-0 space-y-4 border-b border-brand-border px-4 py-4 sm:px-6">
          <QuestionReviewControls
            questions={statuses}
            filter={filter}
            onFilterChange={setFilter}
            headingId="question-results-status-heading"
            heading="Question statuses"
          />
          {!complete && (
            <p className="text-xs text-brand-text/75">
              Summary of currently recorded results. Review Answers remains available for the full question list.
            </p>
          )}
        </div>
      )}
      {visibleQuestions.length === 0 && (
        <div className="space-y-3 p-4 sm:p-6">
          <p className="text-sm text-brand-text">No questions match this status.</p>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setFilter("all")}>
            Show all questions
          </Button>
        </div>
      )}
      <ul aria-label="Completed exam questions" className="min-w-0 space-y-4 p-4 sm:p-6">
        {visibleQuestions.map((question) => {
          const tone = getOutcomeTone(question);
          const styles = cardToneStyles[tone];
          const detailHref = reviewAttemptId &&
            reviewUuidPattern.test(reviewAttemptId) &&
            question.attempt_id === reviewAttemptId &&
            reviewUuidPattern.test(question.question_version_id)
            ? questionReviewHref(reviewAttemptId, question.question_version_id)
            : undefined;

          return (
            <li
              key={question.question_version_id}
              className={`min-w-0 overflow-hidden rounded-xl border bg-white shadow-2xs transition-colors ${styles.card}`}
            >
              {/* Tinted Card Header */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2.5 border-b px-4 py-3 sm:px-5 ${styles.header}`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex size-6 items-center justify-center rounded-full bg-brand-primary text-xs font-bold text-white">
                    {question.position}
                  </span>
                  <h3 className="text-sm font-bold text-brand-text">
                    Question {question.position}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {question.status === "graded" && (
                    <p
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${styles.scorePill}`}
                    >
                      Score: {question.points_earned}/{question.max_points}
                    </p>
                  )}

                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold shadow-2xs ${styles.badge}`}
                  >
                    <OutcomeStatusIcon tone={tone} />
                    <span>{reviewEnabled && resultReviewStatus(question) === "unanswered" ? "Unanswered" : outcomeLabels[tone]}</span>
                  </span>
                </div>
              </div>

              {/* Card Body */}
              <div className="space-y-3.5 p-4 sm:p-5">
                <p className="whitespace-pre-wrap text-sm leading-6 text-brand-text wrap-anywhere">
                  {question.question_text}
                </p>

                {question.learner_response && (
                  <div className="rounded-xl border border-brand-border border-l-3 border-l-brand-primary/50 bg-brand-surface/55 p-3.5">
                    <p className="whitespace-pre-wrap text-sm leading-6 text-brand-text/90 wrap-anywhere">
                      <span className="font-bold text-brand-primary">
                        Your response:
                      </span>{" "}
                      {question.learner_response}
                    </p>
                  </div>
                )}

                {question.status === "pending_manual_grading" && (
                  <p className="flex items-start gap-2 rounded-xl border border-brand-accent/40 bg-brand-accent-tint/60 px-3.5 py-2.5 text-xs font-medium text-amber-950 sm:text-sm">
                    <Clock
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-amber-800"
                    />
                    <span>
                      A final human grade is still pending for this response.
                    </span>
                  </p>
                )}

                {question.status === "unavailable" && (
                  <p className="flex items-start gap-2 rounded-xl border border-brand-border bg-brand-surface/50 px-3.5 py-2.5 text-xs text-brand-text/75 sm:text-sm">
                    <Info
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-brand-text/60"
                    />
                    <span>
                      {question.points_earned === null
                        ? "No recorded grade is available. Open the question to review its original details."
                        : resultReviewStatus(question) === "unanswered"
                          ? "No submitted answer is recorded for this question."
                          : "This question has no gradable response and is not counted as a failure."}
                    </span>
                  </p>
                )}

                {question.feedback && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-brand-primary/25 border-l-3 border-l-brand-primary bg-brand-primary/5 p-3.5 text-sm leading-6 text-brand-text">
                    <MessageSquareText
                      aria-hidden="true"
                      className="mt-1 size-4 shrink-0 text-brand-primary"
                    />
                    <p className="min-w-0 whitespace-pre-wrap wrap-anywhere">
                      <span className="font-bold text-brand-primary">
                        Feedback:
                      </span>{" "}
                      {question.feedback}
                    </p>
                  </div>
                )}

                {detailHref && (
                  <Link
                    href={detailHref}
                    prefetch={false}
                    aria-label={`Review question ${question.position}`}
                    className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-lg text-sm font-semibold text-brand-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                  >
                    Review question
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
