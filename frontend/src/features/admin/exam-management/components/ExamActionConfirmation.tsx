"use client";

import { useEffect, useRef } from "react";
import { Loader2, Trash2 } from "lucide-react";

import { savedQuestionMixSummary } from "@/features/admin/exam-management/domain/exam-question-mix";
import type { AdminPracticeExam } from "@/features/admin/exam-management/types/admin-practice-exam-api.types";
import { statusLabel, type ExamAction } from "@/features/admin/exam-management/utils/exam-management-utils";

interface ExamActionConfirmationProps {
  exam: AdminPracticeExam;
  action: ExamAction;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function ExamActionConfirmation({
  exam,
  action,
  busy,
  onCancel,
  onConfirm,
}: ExamActionConfirmationProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    return () => {
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    if (busy) dialogRef.current?.focus();
  }, [busy]);

  useEffect(() => {
    function handleKeydown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) {
        event.preventDefault();
        onCancel();
      }
      if (event.key !== "Tab") return;
      if (busy) {
        event.preventDefault();
        dialogRef.current?.focus();
        return;
      }
      const first = cancelRef.current;
      const last = confirmRef.current;
      if (!first || !last) return;
      if (!dialogRef.current?.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeydown);
    return () => {
      document.removeEventListener("keydown", handleKeydown);
    };
  }, [busy, onCancel]);

  const publishing = action === "publish";
  const deleting = action === "delete";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-brand-text/45 p-3 backdrop-blur-[1px] sm:items-center sm:p-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        aria-busy={busy}
        role="dialog"
        aria-modal="true"
        aria-labelledby="exam-confirm-title"
        aria-describedby="exam-confirm-description"
        className="max-h-[calc(100dvh-2rem)] w-full min-w-0 max-w-md overflow-y-auto rounded-2xl border border-brand-border bg-white p-5 shadow-xl outline-none wrap-anywhere sm:p-6"
      >
        <h2
          id="exam-confirm-title"
          className="flex items-center gap-2 text-lg font-bold text-brand-text"
        >
          {deleting && (
            <Trash2
              aria-hidden="true"
              className="size-5 shrink-0 text-red-600"
            />
          )}
          <span>
            {deleting
              ? "Delete practice exam?"
              : publishing
                ? "Publish practice exam?"
                : "Unpublish practice exam?"}
          </span>
        </h2>

        {deleting ? (
          <div
            id="exam-confirm-description"
            className="mt-3 space-y-3 text-sm leading-6 text-brand-text/75"
          >
            <p>
              Permanently delete{" "}
              <strong className="text-brand-text">{exam.name}</strong>?
            </p>
            <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 rounded-xl border border-brand-border bg-brand-surface/50 p-3.5">
              <dt className="text-brand-text/70">Status</dt>
              <dd className="text-right font-semibold text-brand-text">
                {statusLabel(exam.status)}
              </dd>
              <dt className="text-brand-text/70">Question count</dt>
              <dd className="text-right font-semibold text-brand-text">
                {exam.question_count ?? "Not configured"}
              </dd>
            </dl>
            <p>
              This removes only the exam configuration, not the questions,
              certification, or category. The server prevents deletion of exams
              with learner history.
            </p>
            <p className="font-semibold text-red-800">
              This action cannot be undone.
            </p>
          </div>
        ) : (
          <p
            id="exam-confirm-description"
            className="mt-3 text-sm leading-6 text-brand-text/75"
          >
            {publishing
              ? `Publish “${exam.name}” with ${exam.question_count ?? "the configured number of"} questions? ${savedQuestionMixSummary(exam)}. Learners will be able to see and start it.`
              : `Unpublish “${exam.name}”? New learner attempts will be blocked. Started attempts can finish and completed results remain available.`}
          </p>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2.5 border-t border-brand-border pt-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            ref={cancelRef}
            onClick={onCancel}
            disabled={busy}
            className="min-h-11 cursor-pointer rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            ref={confirmRef}
            onClick={onConfirm}
            disabled={busy}
            className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-2xs transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50 ${
              deleting
                ? "bg-red-700 hover:bg-red-800 focus-visible:ring-red-600"
                : "bg-brand-primary hover:bg-brand-primary-dark focus-visible:ring-brand-primary"
            }`}
          >
            {busy && (
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            )}
            <span>
              {deleting
                ? busy
                  ? "Deleting..."
                  : "Confirm delete"
                : busy
                  ? "Updating..."
                  : publishing
                    ? "Confirm publish"
                    : "Confirm unpublish"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
