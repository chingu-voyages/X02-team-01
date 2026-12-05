"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  CircleAlert,
  Loader2,
} from "lucide-react";

import QuestionReviewFeedback from "./QuestionReviewFeedback";
import { ApiError } from "@/lib/api-client";
import {
  getManagedQuestion,
  publishManagedQuestion,
  rejectManagedQuestion,
  requestQuestionChanges,
  retireManagedQuestion,
  startQuestionReview,
  submitManagedQuestion,
} from "@/lib/admin-question-api";
import type { AdminQuestionDetail } from "@/types/admin-question-api.types";
import ActionDialog from "./QuestionReviewActionDialog";
import { actions, primaryButton, secondaryButton, destructiveButton } from "./questionReviewActionConfig";
import { describeProblem, getReviewActionState, type Action, type Problem, type Role } from "./questionReviewActionPolicy";

type Props = {
  question: AdminQuestionDetail;
  role: Role;
  userId: string | null;
  token: string;
  onUpdated: (question: AdminQuestionDetail) => void;
  onUnauthorized: (error: ApiError) => void;
  onReload: () => void;
};

export default function QuestionReviewActions({
  question,
  role,
  userId,
  token,
  onUpdated,
  onUnauthorized,
  onReload,
}: Props) {
  const [pending, setPending] = useState<Action | null>(null);
  const [busyAction, setBusyAction] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [success, setSuccess] = useState("");
  const inFlight = useRef(false);
  const active = useRef(true);
  const statusRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const restoreFocus = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const busy = busyAction !== null;

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  useEffect(() => {
    if (success && !busy && !pending) statusRef.current?.focus();
  }, [success, busy, pending]);

  useEffect(() => {
    if (problem && !busy && !pending) errorRef.current?.focus();
  }, [problem, busy, pending]);

  useEffect(() => {
    if (!pending && !busy && restoreFocus.current) {
      restoreFocus.current = false;
      if (!problem?.refresh && triggerRef.current?.isConnected) {
        triggerRef.current.focus();
      }
    }
  }, [pending, busy, problem]);

  const { rejected, published, canEdit, available, guidance } =
    getReviewActionState(question, role, userId);

  function reload() {
    if (!inFlight.current) {
      setPending(null);
      onReload();
    }
  }

  function cancel() {
    if (!inFlight.current) {
      restoreFocus.current = true;
      setPending(null);
      setReason("");
      if (!problem?.refresh) setProblem(null);
    }
  }

  async function run(action: Action) {
    if (inFlight.current || problem?.refresh || !available.includes(action)) {
      return;
    }

    const trimmedReason = reason.trim();
    if (
      (action === "changes" || action === "reject") &&
      (!trimmedReason || trimmedReason.length > 2000)
    ) {
      setProblem({
        message: "Enter a review reason of 1–2,000 characters.",
        refresh: false,
        reason: true,
      });
      return;
    }

    inFlight.current = true;
    setBusyAction(action);
    setProblem(null);
    setSuccess("");

    try {
      const editRevision = [
        question.question_version_id,
        question.last_updated,
        question.review_status,
        question.publication_status,
      ].join("|");
      let updated: AdminQuestionDetail;
      switch (action) {
        case "submit":
          updated = await submitManagedQuestion(token, question.question_id, editRevision);
          break;
        case "start":
          updated = await startQuestionReview(token, question.question_id, editRevision);
          break;
        case "publish":
          updated = await publishManagedQuestion(token, question.question_id, editRevision);
          break;
        case "changes":
          updated = await requestQuestionChanges(
            token,
            question.question_id,
            trimmedReason,
            editRevision,
          );
          break;
        case "reject":
          updated = await rejectManagedQuestion(
            token,
            question.question_id,
            trimmedReason,
            editRevision,
          );
          break;
        case "retire":
          await retireManagedQuestion(token, question.question_id, editRevision);
          updated = await getManagedQuestion(token, question.question_id);
          break;
      }

      if (!active.current) return;
      if (updated.question_id !== question.question_id) {
        throw new Error("Unexpected question response");
      }

      onUpdated(updated);
      setPending(null);
      setReason("");
      setSuccess(actions[action].success);
    } catch (error: unknown) {
      if (!active.current) return;
      if (error instanceof ApiError && error.status === 401) {
        onUnauthorized(error);
        return;
      }
      setProblem(describeProblem(error, action));
    } finally {
      inFlight.current = false;
      if (active.current) setBusyAction(null);
    }
  }

  function choose(action: Action, trigger: HTMLButtonElement) {
    if (
      inFlight.current ||
      pending ||
      problem?.refresh ||
      !available.includes(action)
    ) {
      return;
    }
    if (action === "submit" || action === "start") {
      void run(action);
      return;
    }
    triggerRef.current = trigger;
    setReason("");
    setProblem(null);
    setSuccess("");
    setPending(action);
  }

  const locked = busy || pending !== null || Boolean(problem?.refresh);

  return (
    <div className="min-w-0 space-y-4">
      {/* Status Banner + Action Bar */}
      <div
        className={`flex min-w-0 flex-col gap-4 rounded-2xl border p-4 shadow-2xs sm:p-5 lg:flex-row lg:items-center lg:justify-between ${
          rejected
            ? "border-red-200 bg-red-50/90 text-red-900"
            : published
              ? "border-emerald-200 bg-emerald-50/85 text-emerald-950"
              : "border-brand-secondary bg-brand-surface text-brand-text"
        }`}
      >
        <div className="flex min-w-0 items-start gap-2.5 text-sm leading-6">
          {published ? (
            <CheckCircle2
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 text-emerald-700"
            />
          ) : (
            <CircleAlert
              aria-hidden="true"
              className={`mt-0.5 size-5 shrink-0 ${
                rejected ? "text-red-600" : "text-brand-primary"
              }`}
            />
          )}
          <p className="min-w-0 font-medium wrap-anywhere">
            {guidance}
          </p>
        </div>

        {(canEdit || available.length > 0) && (
          <div
            className="flex min-w-0 shrink-0 flex-col flex-wrap gap-2 sm:flex-row lg:justify-end"
            aria-label="Question actions"
            role="group"
          >
            {canEdit &&
              (locked ? (
                <button type="button" disabled className={secondaryButton}>
                  Edit
                </button>
              ) : (
                <Link
                  href={`/admin/questions/${encodeURIComponent(
                    question.question_id,
                  )}/edit`}
                  className={secondaryButton}
                >
                  Edit
                </Link>
              ))}

            {available.map((action) => (
              <button
                key={action}
                type="button"
                disabled={locked}
                onClick={(event) => choose(action, event.currentTarget)}
                className={
                  action === "reject" || action === "retire"
                    ? destructiveButton
                    : action === "changes"
                      ? secondaryButton
                      : primaryButton
                }
              >
                {busyAction === action && (
                  <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                )}
                <span>
                  {busyAction === action
                    ? actions[action].busy
                    : actions[action].label}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Administrator Feedback */}
      {question.review_note && (
        <QuestionReviewFeedback note={question.review_note} />
      )}

      {/* Action Outcome Alerts */}
      {success && (
        <div
          ref={statusRef}
          tabIndex={-1}
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900 outline-none"
        >
          {success}
        </div>
      )}

      {problem && !pending && (
        <div
          ref={errorRef}
          tabIndex={-1}
          role="alert"
          className="space-y-3 rounded-2xl border border-red-200 bg-red-50/90 p-4 text-sm text-red-900 outline-none"
        >
          <p className="font-medium">{problem.message}</p>
          {problem.refresh && (
            <button type="button" onClick={reload} className={secondaryButton}>
              Reload details
            </button>
          )}
        </div>
      )}

      {pending && (
        <ActionDialog
          action={pending}
          question={question}
          busy={busy}
          reason={reason}
          problem={problem}
          setReason={(value) => {
            setReason(value);
            if (problem?.reason) setProblem(null);
          }}
          onCancel={cancel}
          onConfirm={() => void run(pending)}
          onReload={reload}
        />
      )}
    </div>
  );
}