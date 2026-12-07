"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { useDemoSession } from "@/features/auth/AuthProvider";
import ExamResultsScreen from "./ExamResultsScreen";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function HistoryReturnLink() {
  return (
    <Link
      href="/history"
      prefetch={false}
      className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
    >
      <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
      Back to My History
    </Link>
  );
}

function ResultsRouteContent() {
  const { attemptId: routeAttemptId } = useParams<{ attemptId: string }>();
  const { token, ready } = useDemoSession();

  if (!ready || !token) {
    return (
      <p role="status" className="text-sm text-brand-text/70">
        Checking session...
      </p>
    );
  }

  if (
    !routeAttemptId ||
    routeAttemptId.length !== 36 ||
    !uuidPattern.test(routeAttemptId)
  ) {
    return (
      <section className="mx-auto max-w-6xl space-y-4">
        <HistoryReturnLink />
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          Invalid exam attempt ID.
        </p>
      </section>
    );
  }

  // UUID text is case-insensitive; the API serializes UUIDs in lowercase.
  // Use a canonical ID for the request, component scope and review destination.
  const attemptId = routeAttemptId.toLowerCase();

  return (
    <section className="mx-auto max-w-6xl space-y-6 text-brand-text">
      <div className="space-y-3">
        <HistoryReturnLink />
        <ExamResultsScreen
          key={attemptId}
          attemptId={attemptId}
          reviewHref={`/exams/${encodeURIComponent(attemptId)}/review`}
          accessToken={token}
        />
      </div>
    </section>
  );
}

export default function ExamResultsRouteScreen() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-sm text-brand-text/70">
          Loading exam results...
        </p>
      }
    >
      <ResultsRouteContent />
    </Suspense>
  );
}