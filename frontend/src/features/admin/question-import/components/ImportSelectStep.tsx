"use client";

import type { ChangeEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Loader2,
  RotateCcw,
  Upload,
} from "lucide-react";

import type { QuestionImportHistoryItem } from "@/features/admin/question-import/types/question-import-api.types";
import {
  formatImportDate,
  importActionLabel,
  importStatusClasses,
  importStatusLabel,
} from "@/features/admin/question-import/utils/import-utils";

interface ImportSelectStepProps {
  workbookFile: File | null;
  history: QuestionImportHistoryItem[];
  historyLoading: boolean;
  historyError: string;
  role: string | null;
  busy: boolean;
  onWorkbookInput: (event: ChangeEvent<HTMLInputElement>) => void;
  onValidateWorkbook: () => Promise<void>;
  onRetryHistory: () => void;
  onOpenHistory: (item: QuestionImportHistoryItem) => Promise<void>;
}

export default function ImportSelectStep({
  workbookFile,
  history,
  historyLoading,
  historyError,
  role,
  busy,
  onWorkbookInput,
  onValidateWorkbook,
  onRetryHistory,
  onOpenHistory,
}: ImportSelectStepProps) {
  return (
    <div className="space-y-6">
      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Upload Card */}
        <div className="min-w-0 rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6">
          <h2 className="text-lg font-bold text-brand-text">
            Upload question bank
          </h2>

          <p className="mt-1.5 text-sm leading-6 text-brand-text/70">
            Use the approved Excel template. The file is validated before any
            questions are created.
          </p>

          <label className="mt-5 flex min-h-44 min-w-0 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-brand-border bg-brand-surface/35 px-4 py-6 text-center transition-colors hover:border-brand-primary/60 hover:bg-brand-surface/65 focus-within:ring-2 focus-within:ring-brand-primary sm:px-6">
            <span className="inline-flex size-12 items-center justify-center rounded-full bg-brand-surface text-brand-primary">
              <FileSpreadsheet aria-hidden="true" className="size-6" />
            </span>

            <span className="mt-3 text-sm font-bold text-brand-text">
              Choose Excel file
            </span>

            <span className="mt-1 text-xs text-brand-text/65">
              .xlsx · up to 5 MiB · up to 1,000 questions
            </span>

            <input
              aria-label="Question bank workbook"
              disabled={busy}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={onWorkbookInput}
            />
          </label>

          {workbookFile && (
            <div className="mt-4 flex min-w-0 items-center justify-between gap-3 rounded-xl border border-brand-secondary bg-brand-surface/60 p-3.5 sm:p-4">
              <div className="min-w-0">
                <p className="font-semibold text-brand-text wrap-anywhere">
                  {workbookFile.name}
                </p>

                <p className="mt-0.5 text-xs text-brand-text/65">
                  {Math.ceil(workbookFile.size / 1024)} KiB
                </p>
              </div>

              <CheckCircle2
                aria-label="Workbook selected"
                className="size-5 shrink-0 text-emerald-700"
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => void onValidateWorkbook()}
            disabled={!workbookFile || busy}
            className="mt-5 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto sm:px-6"
          >
            {busy ? (
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Upload aria-hidden="true" className="size-4" />
            )}
            <span>Validate File</span>
          </button>
        </div>

        {/* Template Sidebar */}
        <aside className="flex flex-col justify-between rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6">
          <div>
            <h2 className="text-base font-bold text-brand-text">
              Need the template?
            </h2>

            <p className="mt-1.5 text-sm leading-6 text-brand-text/70">
              Download the current workbook with examples, dropdowns and field
              guidance.
            </p>

            <a
              href="/templates/question-bank-import-template-v2.xlsx"
              download
              className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand-border bg-brand-surface/50 px-4 py-2.5 text-center text-sm font-semibold text-brand-primary transition-colors hover:border-brand-primary/60 hover:bg-brand-surface"
            >
              <Download aria-hidden="true" className="size-4 shrink-0" />
              <span>Download Excel Template</span>
            </a>
          </div>

          <div className="mt-6 border-t border-brand-border pt-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-text/55">
              What happens next
            </p>

            <ol className="mt-3 space-y-2 text-sm text-brand-text/80">
              <li className="flex items-start gap-2">
                <span className="font-bold text-brand-primary">1.</span>
                <span>Validate every row.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-brand-primary">2.</span>
                <span>Resolve catalog references and add images.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-brand-primary">3.</span>
                <span>Review grouped issues.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-brand-primary">4.</span>
                <span>Confirm the import.</span>
              </li>
            </ol>
          </div>
        </aside>
      </div>

      {/* Recent Imports */}
      <section className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-brand-border p-5 sm:px-6">
          <div>
            <h2 className="text-base font-bold text-brand-text sm:text-lg">
              Recent Imports
            </h2>

            <p className="mt-1 text-xs text-brand-text/65 sm:text-sm">
              Reopen a recent validation or review completed and cancelled
              imports.
            </p>
          </div>

          {historyError && (
            <button
              type="button"
              onClick={onRetryHistory}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-brand-primary bg-white px-3.5 py-1.5 text-xs font-semibold text-brand-primary transition-colors hover:bg-brand-surface"
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              <span>Retry</span>
            </button>
          )}
        </div>

        {historyLoading ? (
          <div
            role="status"
            className="flex items-center gap-2.5 p-6 text-sm text-brand-text/70"
          >
            <Loader2
              aria-hidden="true"
              className="size-4 animate-spin text-brand-primary"
            />
            <span>Loading recent imports...</span>
          </div>
        ) : historyError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-6 text-sm text-red-800"
          >
            <AlertCircle
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-red-600"
            />
            <span>{historyError}</span>
          </div>
        ) : history.length === 0 ? (
          <div className="p-5 sm:p-6">
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-brand-border bg-brand-surface/35 px-6 py-8 text-center">
              <span
                aria-hidden="true"
                className="inline-flex size-11 items-center justify-center rounded-full bg-brand-surface text-brand-primary"
              >
                <History className="size-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-brand-text">
                No imports yet
              </p>
              <p className="mt-1 text-xs text-brand-text/65">
                Your recent bulk uploads will appear here.
              </p>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-brand-border">
            {history.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-4 p-5 transition-colors hover:bg-brand-surface/35 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <p className="min-w-0 font-bold text-brand-text wrap-anywhere">
                      {item.original_filename}
                    </p>

                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${importStatusClasses(
                        item.status,
                      )}`}
                    >
                      {importStatusLabel(item.status)}
                    </span>
                  </div>

                  <p className="mt-1.5 text-xs font-medium text-brand-text/75 sm:text-sm">
                    {item.total_rows} question
                    {item.total_rows === 1 ? "" : "s"}
                    {" · "}
                    {item.error_rows} error
                    {item.error_rows === 1 ? "" : "s"}
                    {" · "}
                    {item.warning_rows} warning
                    {item.warning_rows === 1 ? "" : "s"}
                  </p>

                  <p className="mt-1 text-xs text-brand-text/60">
                    {formatImportDate(item.created_at)}
                    {role === "administrator"
                      ? ` · ${item.uploaded_by_name || item.uploaded_by_email}`
                      : ""}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void onOpenHistory(item)}
                  disabled={busy}
                  className="inline-flex min-h-10 w-full shrink-0 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface hover:text-brand-primary disabled:opacity-50 sm:w-auto"
                >
                  {importActionLabel(item.status)}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
