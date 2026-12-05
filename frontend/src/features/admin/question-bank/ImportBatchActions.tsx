"use client";

import Link from "next/link";
import type { ChangeEvent } from "react";
import { CheckCircle2, Loader2, RefreshCw, RotateCcw, Trash2, XCircle } from "lucide-react";
import type { QuestionImportBatch, QuestionImportPublishResponse } from "@/types/question-import-api.types";

export default function ImportActions({
  batch,
  role,
  publishResult,
  busy,
  canRecover,
  onImport,
  onPublish,
  onRevalidate,
  onCancel,
  onCorrectedFile,
  onReset,
}: {
  batch: QuestionImportBatch;
  role: string | null;
  publishResult: QuestionImportPublishResponse | null;
  busy: boolean;
  canRecover: boolean;
  onImport: () => Promise<void>;
  onPublish: () => void;
  onRevalidate: () => Promise<void>;
  onCancel: () => void;
  onCorrectedFile: (event: ChangeEvent<HTMLInputElement>) => void;
  onReset: () => void;
}) {
  if (batch.status === "imported") {
    return (
      <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 text-emerald-700"
            />

            <div>
              <h2 className="font-bold text-brand-text">Already imported</h2>

              <p className="mt-1 text-sm text-brand-text/75">
                This batch created {batch.imported_rows} pending Draft question
                {batch.imported_rows === 1 ? "" : "s"}.
              </p>
            </div>
          </div>

          {publishResult?.all_published && (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4"
            >
              <p className="font-bold text-emerald-950">
                All imported questions are published.
              </p>

              <p className="mt-1 text-sm text-emerald-900">
                {publishResult.published_count} newly published
                {publishResult.already_published_count > 0
                  ? ` · ${publishResult.already_published_count} already published`
                  : ""}
              </p>
            </div>
          )}

          {role === "contributor" && (
            <p className="rounded-xl border border-brand-secondary bg-brand-surface p-4 text-sm text-brand-text">
              This import created drafts. Open the Question Bank to submit any
              remaining drafts for administrator review.
            </p>
          )}

          <p className="text-xs text-brand-text/65">
            Publishing questions does not publish the certification or
            categories.
          </p>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link
              href="/admin/questions"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-brand-border bg-white px-5 py-2.5 text-sm font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface"
            >
              View Question Bank
            </Link>

            {role === "administrator" && !publishResult?.all_published && (
              <button
                type="button"
                onClick={onPublish}
                disabled={busy}
                className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-primary px-6 py-2.5 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark disabled:opacity-50"
              >
                {busy && (
                  <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                )}
                <span>Approve & Publish All {batch.imported_rows}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (batch.status === "cancelled") {
    return (
      <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-bold text-brand-text">Cancelled import</h2>

            <p className="mt-1 text-sm text-brand-text/75">
              This record is read-only. Start a new import or upload the same
              workbook again.
            </p>
          </div>

          <button
            type="button"
            onClick={onReset}
            disabled={busy}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl bg-brand-primary px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            Start New Import
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6">
      <div className="flex flex-col gap-5">
        <div className="flex items-start gap-3">
          {batch.can_import ? (
            <CheckCircle2
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 text-emerald-700"
            />
          ) : (
            <XCircle
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 text-red-700"
            />
          )}

          <div>
            <h2 className="font-bold text-brand-text">
              {batch.can_import
                ? "Ready to import"
                : batch.status === "ready"
                  ? "Preview unavailable"
                  : "Import blocked"}
            </h2>

            <p className="mt-1 text-sm text-brand-text/75">
              {batch.can_import
                ? `All ${batch.valid_rows} questions will be created as pending, unpublished Drafts.`
                : batch.status === "ready"
                  ? "Refresh validation before importing questions."
                  : `Fix all ${batch.error_rows} row${
                      batch.error_rows === 1 ? "" : "s"
                    } with errors before importing. No questions have been created.`}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-brand-border pt-4 sm:flex-row sm:flex-wrap sm:items-center">
          <label
            className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-brand-border bg-white px-4 py-2.5 text-sm font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface ${
              busy || !canRecover ? "pointer-events-none opacity-50" : ""
            }`}
          >
            <RotateCcw
              aria-hidden="true"
              className="size-4 text-brand-primary"
            />
            <span>Upload Corrected File</span>

            <input
              aria-label="Corrected question bank workbook"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              disabled={busy || !canRecover}
              onChange={onCorrectedFile}
            />
          </label>

          <button
            type="button"
            onClick={() => void onRevalidate()}
            disabled={busy || !canRecover}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-brand-border bg-white px-4 py-2.5 text-sm font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface disabled:opacity-50"
          >
            <RefreshCw
              aria-hidden="true"
              className={`size-4 text-brand-primary ${
                busy ? "animate-spin" : ""
              }`}
            />
            <span>Revalidate</span>
          </button>

          <button
            type="button"
            onClick={onCancel}
            disabled={busy || !canRecover}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50"
          >
            <Trash2 aria-hidden="true" className="size-4" />
            <span>Cancel Import</span>
          </button>

          {batch.can_import && (
            <button
              type="button"
              onClick={() => void onImport()}
              disabled={busy}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-primary px-6 py-2.5 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark disabled:opacity-50 sm:ml-auto"
            >
              {busy && (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              )}
              <span>Import {batch.valid_rows} Questions</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
