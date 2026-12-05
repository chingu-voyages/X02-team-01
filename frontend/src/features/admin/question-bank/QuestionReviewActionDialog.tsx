"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";
import { Loader2 } from "lucide-react";
import type { AdminQuestionDetail } from "@/types/admin-question-api.types";
import type { Action, Problem } from "./questionReviewActionPolicy";
import { actions, primaryButton, secondaryButton } from "./questionReviewActionConfig";

export default function ActionDialog({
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
