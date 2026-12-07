"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { useDemoSession } from "@/features/auth/AuthProvider";
import CompletedQuestionReviewScreen from "./CompletedQuestionReviewScreen";
import { reviewUuidPattern } from "@/lib/exam-review";
import { parseJournalOffset } from "@/lib/journal";

function QuestionReviewRouteContent() {
  const { attemptId, questionVersionId } = useParams<{
    attemptId: string;
    questionVersionId: string;
  }>();
  const { token, ready } = useDemoSession();
  const search = useSearchParams();

  if (!ready || !token) {
    return (
      <p role="status" className="text-sm text-brand-text/70">
        Checking session...
      </p>
    );
  }

  const validAttempt =
    typeof attemptId === "string" && reviewUuidPattern.test(attemptId);

  if (
    !validAttempt ||
    typeof questionVersionId !== "string" ||
    !reviewUuidPattern.test(questionVersionId)
  ) {
    return (
      <section className="mx-auto max-w-6xl space-y-4 text-brand-text">
        <Link
          href={
            validAttempt
              ? `/exams/${encodeURIComponent(attemptId)}/review`
              : "/categories"
          }
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
        >
          <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
          {validAttempt ? "Back to questions" : "Back to practice exams"}
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">
          Question review unavailable
        </h1>
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          Invalid question review link.
        </p>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-6xl space-y-6 text-brand-text">
      <CompletedQuestionReviewScreen
        attemptId={attemptId}
        questionVersionId={questionVersionId}
        accessToken={token}
        returnToJournal={search.get("from") === "journal"}
        journalOffset={parseJournalOffset(search.get("journalOffset"))}
      />
    </section>
  );
}

export default function CompletedQuestionReviewRouteScreen() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-sm text-brand-text/70">
          Loading question review...
        </p>
      }
    >
      <QuestionReviewRouteContent />
    </Suspense>
  );
}