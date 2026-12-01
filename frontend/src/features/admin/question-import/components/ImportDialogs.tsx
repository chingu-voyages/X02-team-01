"use client";

import { Loader2 } from "lucide-react";
import type { ConfirmationAction } from "@/features/admin/question-import/utils/import-utils";

export function PublishConfirmationDialog({
  count,
  busy,
  onClose,
  onConfirm,
}: {
  count: number;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-text/45 p-4 backdrop-blur-[1px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="publish-import-title"
        className="max-h-[calc(100dvh-2rem)] w-full min-w-0 max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-brand-border bg-white p-5 shadow-xl sm:p-6"
      >
        <h2
          id="publish-import-title"
          className="text-lg font-bold text-brand-text"
        >
          Approve and publish {count} question{count === 1 ? "" : "s"}?
        </h2>

        <p className="mt-3 text-sm leading-6 text-brand-text/75">
          Every eligible question created by this import will become Approved
          and Active. The whole batch is checked before any question is changed.
        </p>

        <p className="mt-3 rounded-xl border border-brand-accent/40 bg-brand-accent-tint/75 p-3.5 text-sm font-semibold text-amber-950">
          This does not publish the certification or categories.
        </p>

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-white px-5 py-2.5 text-sm font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface disabled:opacity-50"
          >
            Keep as Drafts
          </button>

          <button
            type="button"
            onClick={() => void onConfirm()}
            disabled={busy}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark disabled:opacity-50"
          >
            {busy && (
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            )}
            <span>
              Publish {count} Question{count === 1 ? "" : "s"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function ConfirmationDialog({
  action,
  file,
  busy,
  onClose,
  onConfirm,
}: {
  action: Exclude<ConfirmationAction, null>;
  file: File | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const replacing = action === "replace";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-text/45 p-4 backdrop-blur-[1px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-confirmation-title"
        className="max-h-[calc(100dvh-2rem)] w-full min-w-0 max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-brand-border bg-white p-5 shadow-xl sm:p-6"
      >
        <h2
          id="import-confirmation-title"
          className="text-lg font-bold text-brand-text"
        >
          {replacing ? "Replace this import?" : "Cancel this import?"}
        </h2>

        <p className="mt-3 text-sm leading-6 text-brand-text/75">
          {replacing
            ? "The current validation and any temporary images will be discarded before the corrected workbook is validated."
            : "No questions have been created. The validation results and any temporary images will be discarded."}
        </p>

        {replacing && file && (
          <p className="mt-3 rounded-xl border border-brand-border bg-brand-surface/60 p-3 text-sm font-semibold text-brand-text">
            {file.name}
          </p>
        )}

        <p className="mt-3 text-sm font-semibold text-brand-text">
          This action cannot be undone.
        </p>

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-white px-5 py-2.5 text-sm font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface disabled:opacity-50"
          >
            Keep Import
          </button>

          <button
            type="button"
            onClick={() => void onConfirm()}
            disabled={busy}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-red-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-800 disabled:opacity-50"
          >
            {busy && (
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            )}
            <span>{replacing ? "Replace and Validate" : "Cancel Import"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
