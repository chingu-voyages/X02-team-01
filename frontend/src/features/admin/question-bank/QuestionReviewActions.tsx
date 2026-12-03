"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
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
import { canEditBankQuestion, questionBankStatus } from "@/lib/question-workflow";

type Role = "learner" | "contributor" | "administrator" | null;
type Action = "submit" | "start" | "publish" | "changes" | "reject" | "retire";

type Props = {
  question: AdminQuestionDetail;
  role: Role;
  userId: string | null;
  token: string;
  onUpdated: (question: AdminQuestionDetail) => void;
  onUnauthorized: (error: ApiError) => void;
  onReload: () => void;
};

const actions: Record<
  Action,
  {
    label: string;
    busy: string;
    title: string;
    description: string;
    success: string;
  }
> = {
  submit: {
    label: "Submit for Review",
    busy: "Submitting...",
    title: "Submit for review?",
    description:
      "Send this draft to an administrator. Submission does not publish the question.",
    success: "Question submitted for review.",
  },
  start: {
    label: "Start Review",
    busy: "Starting...",
    title: "Start review?",
    description: "Mark this submission as in review.",
    success: "Review started.",
  },
  publish: {
    label: "Approve & Publish",
    busy: "Publishing...",
    title: "Approve and publish question?",
    description:
      "This version will become available for future practice exams, subject to question eligibility. Existing learner attempts keep their original question versions.",
    success: "Question approved and published.",
  },
  changes: {
    label: "Request Changes",
    busy: "Returning...",
    title: "Request changes?",
    description:
      "Return this question to an editable draft with feedback for its author. This version will remain unpublished.",
    success: "Changes requested. The question has returned to draft.",
  },
  reject: {
    label: "Reject",
    busy: "Rejecting...",
    title: "Reject question?",
    description:
      "This version will be retained as inactive and cannot be edited or published through the normal draft workflow. Any earlier active version is preserved.",
    success: "Question rejected and retained as inactive.",
  },
  retire: {
    label: "Retire",
    busy: "Retiring...",
    title: "Retire question?",
    description:
      "Exclude this question from future exams. Previous learner attempts retain their pinned question versions, answers and results.",
    success: "Question retired.",
  },
};

const primaryButton =
  "inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 py-2 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto";

const secondaryButton =
  "inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-semibold text-brand-text shadow-2xs transition-colors hover:border-brand-primary/60 hover:bg-brand-surface focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto";

const destructiveButton =
  "inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 shadow-2xs transition-colors hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto";

type Problem = { message: string; refresh: boolean; reason?: boolean };

function describeProblem(error: unknown, action: Action): Problem {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return {
        message:
          "You no longer have permission to perform this action. Reload the question to check its current state.",
        refresh: true,
      };
    }
    if (error.status === 404 || error.status === 409) {
      return {
        message:
          "The question is no longer available in this state. Reload its details before trying again.",
        refresh: true,
      };
    }
    if (error.status === 422 && (action === "changes" || action === "reject")) {
      return {
        message:
          "Enter a valid review reason of no more than 2,000 characters.",
        refresh: false,
        reason: true,
      };
    }
    if (error.status === 422) {
      return {
        message:
          "The question could not be validated. Check its details before trying again.",
        refresh: true,
      };
    }
  }
  return {
    message:
      "We could not confirm the action. Reload the question to check whether it succeeded before trying again.",
    refresh: true,
  };
}

function ActionDialog({
  action,
  question,
  busy,
  reason,
  problem,
  setReason,
  onCancel,
  onConfirm,
  onReload,
}: {
  action: Action;
  question: AdminQuestionDetail;
  busy: boolean;
  reason: string;
  problem: Problem | null;
  setReason: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
  onReload: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const problemRef = useRef<HTMLParagraphElement>(null);
  const needsReason = action === "changes" || action === "reject";

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  useEffect(() => {
    if (busy) dialogRef.current?.focus();
    else if (problem?.reason) reasonRef.current?.focus();
    else if (problem) problemRef.current?.focus();
  }, [busy, problem]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      if (!busy) onCancel();
    }
    if (event.key !== "Tab") return;

    const elements = dialogRef.current?.querySelectorAll<HTMLElement>(
      "button:not(:disabled), textarea:not(:disabled)",
    );
    if (!elements || elements.length === 0) {
      event.preventDefault();
      return;
    }

    const first = elements[0];
    const last = elements[elements.length - 1];
    const focused = document.activeElement;

    if (
      !Array.from(elements).some((item) => item === focused) ||
      (event.shiftKey && focused === first) ||
      (!event.shiftKey && focused === last)
    ) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  const isDestructiveConfirm = action === "reject" || action === "retire";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-text/45 p-3 backdrop-blur-[1px] sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-busy={busy}
        aria-labelledby="review-action-title"
        aria-describedby="review-action-description"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-brand-border bg-white p-5 shadow-xl outline-none sm:p-6"
      >
        <h2
          id="review-action-title"
          className="text-lg font-bold text-brand-text sm:text-xl"
        >
          {actions[action].title}
        </h2>

        <p className="mt-2 rounded-xl border border-brand-border bg-brand-surface/40 px-3.5 py-2.5 text-sm font-medium text-brand-text wrap-anywhere">
          {question.question_text}
        </p>

        <p
          id="review-action-description"
          className="mt-3 text-sm leading-6 text-brand-text/75"
        >
          {actions[action].description}
        </p>

        {needsReason && (
          <div className="mt-4">
            <label
              htmlFor="review-reason"
              className="block text-xs font-semibold text-brand-text/80 sm:text-sm"
            >
              Review reason (required)
            </label>
            <textarea
              ref={reasonRef}
              id="review-reason"
              rows={5}
              maxLength={2000}
              required
              value={reason}
              disabled={busy}
              onChange={(event) => setReason(event.target.value)}
              aria-invalid={problem?.reason || undefined}
              aria-describedby={
                problem?.reason
                  ? "review-reason-help review-action-error"
                  : "review-reason-help"
              }
              className="mt-1.5 w-full min-w-0 resize-y rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2.5 text-base text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none aria-invalid:border-red-600 sm:text-sm"
            />
            <p
              id="review-reason-help"
              className="mt-1.5 text-xs text-brand-text/65"
            >
              Explain the outcome clearly. {reason.length}/2,000 characters.
            </p>
          </div>
        )}

        {problem && (
          <p
            id="review-action-error"
            ref={problemRef}
            tabIndex={-1}
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50/90 p-3.5 text-sm leading-5 text-red-900 wrap-anywhere"
          >
            {problem.message}
          </p>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2.5 border-t border-brand-border pt-4 sm:flex-row sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={secondaryButton}
          >
            Cancel
          </button>

          {problem?.refresh ? (
            <button
              type="button"
              disabled={busy}
              onClick={onReload}
              className={primaryButton}
            >
              Reload details
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={onConfirm}
              className={
                isDestructiveConfirm
                  ? "inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-red-800 focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                  : primaryButton
              }
            >
              {busy && (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              )}
              <span>
                {busy
                  ? actions[action].busy
                  : action === "publish"
                    ? "Confirm publish"
                    : action === "reject"
                      ? "Confirm rejection"
                      : action === "retire"
                        ? "Confirm retirement"
                        : "Send feedback"}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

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

  const admin = role === "administrator";
  const owner =
    role === "contributor" &&
    Boolean(userId) &&
    userId === question.created_by_id;
  const rejected =
    question.review_status === "rejected" ||
    question.publication_status === "inactive";
  const retired = question.publication_status === "retired";
  const published = question.publication_status === "active";
  const draft =
    !rejected &&
    question.publication_status === "draft" &&
    question.review_status === "pending";
  const submitted =
    !rejected &&
    question.publication_status === "draft" &&
    question.review_status === "submitted";
  const reviewing =
    !rejected &&
    question.publication_status === "draft" &&
    question.review_status === "in_review";
  const canEdit = canEditBankQuestion(question, role, userId);
  const changesRequested = questionBankStatus(question) === "Changes Requested";
  const canResubmitAdminDraft =
    admin && changesRequested && Boolean(userId) && userId === question.created_by_id;

  const available: Action[] = [];
  if (!rejected && !retired) {
    if ((owner && draft) || canResubmitAdminDraft) available.push("submit");
    if (admin && submitted) available.push("start", "reject");
    if (admin && ((draft && !changesRequested) || reviewing)) available.push("publish");
    if (admin && reviewing) available.push("changes", "reject");
    if (admin && published) available.push("retire");
  }

  const guidance = retired
    ? "Retired — excluded from future practice exams. Historical attempts are preserved."
    : rejected
      ? "Rejected / inactive — retained as a read-only record. This version cannot be published."
      : published
        ? "Published — this version is available for eligible future exams."
        : submitted
          ? admin
            ? "Submitted — start review to approve or request changes, or reject with a reason."
            : "Submitted — waiting for an administrator to start review."
          : reviewing
            ? admin
              ? "In Review — approve and publish, request changes, or reject with a reason."
              : "In Review — an administrator is reviewing your submission."
            : draft
              ? changesRequested
                ? admin && !canResubmitAdminDraft
                  ? "Changes requested — wait for resubmission before publishing."
                  : "Changes requested — review the feedback before editing or resubmitting."
                : admin
                  ? "Draft — check the question and publish it when ready."
                  : "Draft — save your changes, then submit for administrator review."
              : "This version has no available workflow actions in its current state.";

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