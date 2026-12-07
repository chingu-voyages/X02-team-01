"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  CircleX,
  Clock,
  History,
} from "lucide-react";

import PageHeader from "@/components/layouts/PageHeader";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/AuthProvider";
import { ApiError } from "@/lib/api-client";
import { getExamHistory } from "@/lib/exam-history";
import { formatScorePercent } from "@/lib/format-score-percent";
import type {
  ExamHistory,
  ExamHistoryAttempt,
} from "@/types/exam-history.types";

type HistoryState =
  | { status: "loading" }
  | { status: "success"; data: ExamHistory }
  | { status: "error"; message: string; retryable: boolean };
type ScopedState = { accessToken: string; retry: number; result: HistoryState };

function historyError(error: unknown): HistoryState {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return {
        status: "error",
        message: "Your session has expired. Please sign in again.",
        retryable: false,
      };
    }
    if (error.status === 403) {
      return {
        status: "error",
        message: "You do not have access to this exam history.",
        retryable: false,
      };
    }
  }
  return {
    status: "error",
    message: "We couldn't load your exam history. Please try again.",
    retryable: true,
  };
}

function resultInfo(attempt: ExamHistoryAttempt) {
  switch (attempt.result_status) {
    case "finalized":
      return attempt.passed
        ? {
            label: "Passed",
            Icon: CircleCheck,
            classes: "bg-green-50 text-green-800",
          }
        : {
            label: "Not passed",
            Icon: CircleX,
            classes: "bg-red-50 text-red-800",
          };
    case "pending_manual_grading":
      return {
        label: "Pending grading",
        Icon: Clock,
        classes: "bg-amber-50 text-amber-900",
      };
    case "not_assessed":
      return {
        label: "Not assessed",
        Icon: CircleHelp,
        classes: "bg-slate-100 text-slate-800",
      };
    case "unavailable":
      return {
        label: "Result unavailable",
        Icon: CircleHelp,
        classes: "bg-slate-100 text-slate-800",
      };
  }
}

const dateFormat = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

function AttemptCard({
  attempt,
  number,
}: {
  attempt: ExamHistoryAttempt;
  number: number | null;
}) {
  const name =
    attempt.name?.trim() || `${attempt.certification_name} — Practice exam`;
  const { label, Icon, classes } = resultInfo(attempt);
  const date =
    attempt.submitted_at === null
      ? "Completion date unavailable"
      : dateFormat.format(new Date(attempt.submitted_at));
  const resultHref = `/exams/${encodeURIComponent(attempt.attempt_id)}/results`;
  const attemptLabel = number === null ? "" : `, completed attempt ${number}`;
  return (
    <li className="min-w-0 rounded-2xl border border-brand-border bg-white p-4 shadow-xs sm:p-5">
      <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="wrap-anywhere text-lg font-bold leading-snug">
            {name}
          </h3>
          {attempt.name?.trim() && (
            <p className="wrap-anywhere text-sm text-brand-text/80">
              {attempt.certification_name}
            </p>
          )}
          <p className="wrap-anywhere text-sm leading-6 text-brand-text/80">
            {attempt.submitted_at === null ? (
              date
            ) : (
              <>
                Completed <time dateTime={attempt.submitted_at}>{date}</time>
              </>
            )}
          </p>
          {number !== null && (
            <p className="text-sm text-brand-text/80">
              Completed attempt {number}
            </p>
          )}
        </div>
        <div className="flex min-w-0 flex-col items-start gap-2 sm:items-end sm:text-right">
          {attempt.result_status === "finalized" && (
            <p className="text-2xl font-bold tabular-nums">
              <span className="sr-only">Final score: </span>
              {formatScorePercent(attempt.score_percent)}
            </p>
          )}
          <span
            className={`inline-flex max-w-full items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold ${classes}`}
          >
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            <span className="wrap-anywhere">{label}</span>
          </span>
        </div>
      </div>
      {attempt.result_status === "pending_manual_grading" && (
        <p className="mt-3 text-sm leading-6 text-brand-text/80">
          Your final score will appear after your written responses are graded.
        </p>
      )}
      <div className="mt-4 border-t border-brand-border pt-3">
        <Link
          href={resultHref}
          prefetch={false}
          aria-label={`View results for ${name}${attemptLabel}, ${date}`}
          className="inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-brand-primary px-3 py-2 text-sm font-semibold text-brand-primary hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary sm:w-auto"
        >
          View results{" "}
          <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
        </Link>
      </div>
    </li>
  );
}

function AttemptList({ attempts }: { attempts: ExamHistoryAttempt[] }) {
  // Number only known exam identities; never group legacy attempts by name or
  // certification. Count completed attempts (not abandoned/in-progress exams).
  const totals = new Map<string, number>();
  for (const attempt of attempts) {
    if (attempt.practice_exam_id && attempt.submitted_at !== null) {
      const id = attempt.practice_exam_id.toLowerCase();
      totals.set(id, (totals.get(id) ?? 0) + 1);
    }
  }
  const numbered = attempts.map((attempt) => {
    const id = attempt.practice_exam_id?.toLowerCase();
    const number =
      id && attempt.submitted_at !== null ? (totals.get(id) ?? null) : null;
    if (id && number !== null) totals.set(id, number - 1);
    return { attempt, number };
  });
  return (
    <section
      aria-labelledby="history-attempts-heading"
      className="min-w-0 space-y-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="history-attempts-heading" className="text-lg font-bold">
          Completed attempts
        </h2>
        <p role="status" className="text-sm text-brand-text/80">
          {attempts.length} {attempts.length === 1 ? "attempt" : "attempts"} ·
          Newest first
        </p>
      </div>
      <ol
        aria-label="Completed practice exam attempts"
        className="min-w-0 space-y-3"
      >
        {numbered.map(({ attempt, number }) => (
          <AttemptCard
            key={attempt.attempt_id}
            attempt={attempt}
            number={number}
          />
        ))}
      </ol>
    </section>
  );
}

export default function ExamHistoryScreen({
  accessToken,
}: {
  accessToken: string;
}) {
  const { logout } = useAuth();
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<ScopedState | null>(null);
  // Hide an old session's data synchronously, then cancel its pending request.
  const result: HistoryState =
    state?.accessToken === accessToken && state.retry === retry
      ? state.result
      : { status: "loading" };

  useEffect(() => {
    const controller = new AbortController();
    const scope = { accessToken, retry };
    getExamHistory(accessToken, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted)
          setState({ ...scope, result: { status: "success", data } });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ ...scope, result: historyError(error) });
        if (error instanceof ApiError && error.status === 401) logout();
      });
    return () => controller.abort();
  }, [accessToken, retry, logout]);

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <PageHeader
        title="My History"
        subtitle="Revisit your completed practice exams, see your results and review your answers."
        primaryAction={{
          label: "Back to practice exams",
          href: "/categories",
          icon: <ArrowLeft aria-hidden="true" className="size-4" />,
        }}
      />
      {result.status === "loading" ? (
        <p
          role="status"
          className="rounded-xl border border-brand-border bg-white p-4"
        >
          Loading exam history...
        </p>
      ) : result.status === "error" ? (
        <section className="space-y-4 rounded-2xl border border-brand-border bg-white p-4 sm:p-6">
          <h2 className="text-lg font-bold">History unavailable</h2>
          <p role="alert" className="text-sm leading-6 text-red-800">
            {result.message}
          </p>
          {result.retryable && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
              onClick={() => setRetry((count) => count + 1)}
            >
              Retry loading history
            </Button>
          )}
        </section>
      ) : result.data.attempts.length === 0 ? (
        <section className="space-y-3 rounded-2xl border border-brand-border bg-white p-5 sm:p-8">
          <History aria-hidden="true" className="size-8 text-brand-primary" />
          <h2 className="text-lg font-bold">No completed exams yet</h2>
          <p className="text-sm leading-6 text-brand-text/80">
            Your completed practice exams will appear here, including any
            awaiting written-answer grading.
          </p>
          <Link
            href="/categories"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-brand-primary px-4 py-2 text-center text-sm font-semibold text-white hover:bg-brand-primary-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary sm:w-auto"
          >
            Browse practice exams
          </Link>
        </section>
      ) : (
        <AttemptList attempts={result.data.attempts} />
      )}
    </div>
  );
}
