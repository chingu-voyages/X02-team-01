"use client";

import Link from "next/link";
import type { ChangeEvent, DragEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
  XCircle,
} from "lucide-react";

import ImportCatalogResolution from "@/features/admin/question-import/components/ImportCatalogResolution";
import type { ApiError } from "@/shared/api/api-client";
import type { ImportCatalogConfirmation } from "@/features/admin/question-import/api/question-import-catalog-api";
import type {
  QuestionImportBatch,
  QuestionImportIssue,
  QuestionImportPublishResponse,
  QuestionImportRow,
} from "@/features/admin/question-import/types/question-import-api.types";
import {
  type IssueGroup,
  type RowFilter,
  rowStatusClasses,
  rowStatusLabel,
  typeLabel,
} from "@/features/admin/question-import/utils/import-utils";

interface ImportPreviewStepProps {
  batch: QuestionImportBatch;
  token: string;
  role: string | null;
  rows: QuestionImportRow[];
  rowsTotal: number;
  rowFilter: RowFilter;
  page: number;
  pageCount: number;
  visibleErrorCount: number;
  missingImages: string[];
  issueGroups: IssueGroup[];
  publishResult: QuestionImportPublishResponse | null;
  busy: boolean;
  canRecover: boolean;
  onConfirmCatalog: (payload: ImportCatalogConfirmation) => Promise<void>;
  onUnauthorized: (error: ApiError) => void;
  onImageDrop: (event: DragEvent<HTMLDivElement>) => void;
  onImageInput: (event: ChangeEvent<HTMLInputElement>) => void;
  onFilterChange: (filter: RowFilter) => Promise<void>;
  onPageChange: (page: number) => Promise<void>;
  onImport: () => Promise<void>;
  onOpenPublishConfirmation: () => void;
  onRevalidate: () => Promise<void>;
  onOpenCancelConfirmation: () => void;
  onCorrectedFile: (event: ChangeEvent<HTMLInputElement>) => void;
  onReset: () => void;
}

export default function ImportPreviewStep({
  batch,
  token,
  role,
  rows,
  rowsTotal,
  rowFilter,
  page,
  pageCount,
  visibleErrorCount,
  missingImages,
  issueGroups,
  publishResult,
  busy,
  canRecover,
  onConfirmCatalog,
  onUnauthorized,
  onImageDrop,
  onImageInput,
  onFilterChange,
  onPageChange,
  onImport,
  onOpenPublishConfirmation,
  onRevalidate,
  onOpenCancelConfirmation,
  onCorrectedFile,
  onReset,
}: ImportPreviewStepProps) {
  const needsCatalogResolution =
    batch.status === "invalid" &&
    issueGroups.some((group) =>
      [
        "CERTIFICATION_NOT_FOUND",
        "CATEGORY_NOT_FOUND",
        "AMBIGUOUS_CATALOG_REFERENCE",
        "CATEGORY_CERTIFICATION_MISMATCH",
      ].includes(group.code),
    );

  return (
    <div className="space-y-5">
      {/* 4-Card Summary Grid */}
      <div className="grid min-w-0 grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <SummaryCard label="Total" value={batch.total_rows} />
        <SummaryCard label="Ready" value={batch.valid_rows} tone="success" />
        <SummaryCard
          label="Errors"
          value={batch.error_rows}
          tone={batch.error_rows ? "danger" : "neutral"}
        />
        <SummaryCard
          label="Warnings"
          value={batch.warning_rows}
          tone="warning"
        />
      </div>

      {/* Cancelled Notice */}
      {batch.status === "cancelled" && (
        <div className="rounded-2xl border border-brand-border bg-brand-surface/70 p-5">
          <div className="flex items-start gap-3">
            <Trash2
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 text-brand-text/70"
            />

            <div>
              <h2 className="font-bold text-brand-text">Import cancelled</h2>

              <p className="mt-1 text-sm text-brand-text/75">
                No questions were created. The previous validation remains
                available as a read-only audit record.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Missing Catalog Records */}
      {needsCatalogResolution && (
        <ImportCatalogResolution
          key={`${batch.id}:${batch.validated_at}:${role}`}
          batchId={batch.id}
          token={token}
          role={role}
          busy={busy}
          onConfirm={onConfirmCatalog}
          onUnauthorized={onUnauthorized}
        />
      )}

      {/* Grouped Issues */}
      {issueGroups.length > 0 && <IssueSummary groups={issueGroups} />}

      {/* Missing Images Dropzone */}
      {missingImages.length > 0 && batch.status !== "cancelled" && (
        <div className="rounded-2xl border border-brand-accent/40 bg-brand-accent-tint/60 p-5">
          <div className="flex items-start gap-3">
            <ImagePlus
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 text-amber-900"
            />

            <div className="min-w-0 flex-1">
              <h2 className="font-bold text-amber-950">
                Add referenced images
              </h2>

              <p className="mt-1 text-sm text-amber-950/85">
                The workbook references {missingImages.length} image
                {missingImages.length === 1 ? "" : "s"} that have not been
                supplied.
              </p>

              <div className="mt-3 flex flex-wrap gap-2">
                {missingImages.map((filename) => (
                  <span
                    key={filename}
                    className="max-w-full rounded-full border border-brand-accent/40 bg-white px-3 py-1 text-xs font-semibold text-amber-950 wrap-anywhere"
                  >
                    {filename}
                  </span>
                ))}
              </div>

              <div
                onDragOver={(event) => event.preventDefault()}
                onDrop={onImageDrop}
                className="mt-4 rounded-xl border-2 border-dashed border-brand-accent/50 bg-white p-5 text-center"
              >
                <p className="text-sm font-bold text-brand-text">
                  Drop PNG, JPEG or WebP files here
                </p>

                <p className="mt-1 text-xs text-brand-text/65">
                  Filenames are matched to the workbook automatically.
                </p>

                <label className="mt-3 inline-flex min-h-10 w-full cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-brand-surface/50 px-4 py-2 text-sm font-semibold text-brand-primary transition-colors hover:border-brand-primary/60 hover:bg-brand-surface focus-within:ring-2 focus-within:ring-brand-primary sm:w-auto">
                  <span>Browse Images</span>

                  <input
                    aria-label="Import images"
                    disabled={busy}
                    type="file"
                    multiple
                    accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={onImageInput}
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Validation Preview Table */}
      <ValidationPreview
        batch={batch}
        rows={rows}
        rowsTotal={rowsTotal}
        rowFilter={rowFilter}
        page={page}
        pageCount={pageCount}
        visibleErrorCount={visibleErrorCount}
        busy={busy}
        onFilter={onFilterChange}
        onPage={onPageChange}
      />

      {/* Batch Actions Card */}
      <ImportActions
        batch={batch}
        role={role}
        publishResult={publishResult}
        busy={busy}
        canRecover={canRecover}
        onImport={onImport}
        onPublish={onOpenPublishConfirmation}
        onRevalidate={onRevalidate}
        onCancel={onOpenCancelConfirmation}
        onCorrectedFile={onCorrectedFile}
        onReset={onReset}
      />
    </div>
  );
}

function SummaryCard({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: number;
  tone?: "neutral" | "success" | "danger" | "warning";
}) {
  const classes = {
    neutral: "border-brand-border bg-white text-brand-text",
    success: "border-emerald-200 bg-emerald-50/75 text-emerald-950",
    danger: "border-red-200 bg-red-50/75 text-red-950",
    warning: "border-brand-accent/40 bg-brand-accent-tint/70 text-amber-950",
  }[tone];

  return (
    <div
      className={`min-w-0 rounded-2xl border p-4 shadow-2xs sm:p-5 ${classes}`}
    >
      <p className="text-[11px] font-bold uppercase tracking-wider opacity-70">
        {label}
      </p>

      <p className="mt-1.5 text-2xl font-bold tabular-nums sm:text-3xl">
        {value}
      </p>
    </div>
  );
}

function IssueSummary({ groups }: { groups: IssueGroup[] }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-red-200 bg-white shadow-2xs">
      <div className="border-b border-red-100 bg-red-50/80 p-5">
        <div className="flex items-start gap-3">
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-red-700"
          />

          <div>
            <h2 className="font-bold text-red-950">Issues to resolve</h2>

            <p className="mt-1 text-sm text-red-900/85">
              Repeated row errors are grouped so you can correct the workbook
              efficiently.
            </p>
          </div>
        </div>
      </div>

      <div className="divide-y divide-brand-border">
        {groups.map((group) => (
          <div key={group.key} className="p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="font-bold text-brand-text">{group.code}</p>

                <p className="mt-1 text-sm text-brand-text/75">
                  {group.message}
                </p>

                {group.valuePreview && (
                  <p className="mt-2 text-xs text-brand-text/65">
                    Value:{" "}
                    <code className="rounded-md bg-brand-surface px-2 py-0.5 font-mono text-brand-primary">
                      {group.valuePreview}
                    </code>
                  </p>
                )}
              </div>

              <span className="shrink-0 self-start rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-bold text-red-800">
                Affects {group.count} row{group.count === 1 ? "" : "s"}
              </span>
            </div>

            <p className="mt-2.5 text-xs text-brand-text/60">
              Rows: {group.rowNumbers.slice(0, 12).join(", ")}
              {group.rowNumbers.length > 12 ? "…" : ""}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

function ValidationPreview({
  batch,
  rows,
  rowsTotal,
  rowFilter,
  page,
  pageCount,
  visibleErrorCount,
  busy,
  onFilter,
  onPage,
}: {
  batch: QuestionImportBatch;
  rows: QuestionImportRow[];
  rowsTotal: number;
  rowFilter: RowFilter;
  page: number;
  pageCount: number;
  visibleErrorCount: number;
  busy: boolean;
  onFilter: (filter: RowFilter) => Promise<void>;
  onPage: (page: number) => Promise<void>;
}) {
  return (
    <div className="min-w-0 overflow-hidden rounded-2xl border border-brand-border bg-white shadow-2xs">
      <div className="flex min-w-0 flex-col gap-3 border-b border-brand-border p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div>
          <h2 className="text-base font-bold text-brand-text">
            Validation Preview
          </h2>

          <p className="mt-1 text-xs text-brand-text/65">
            {batch.original_filename}
            {" · "}
            Contract {batch.template_version}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(["all", "valid", "invalid"] as const).map((filter) => (
            <button
              key={filter}
              type="button"
              onClick={() => void onFilter(filter)}
              disabled={busy}
              aria-pressed={rowFilter === filter}
              className={`min-h-10 cursor-pointer rounded-full px-4 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                rowFilter === filter
                  ? "bg-brand-primary text-white shadow-2xs"
                  : "border border-brand-border bg-white text-brand-text hover:border-brand-primary/60 hover:bg-brand-surface"
              }`}
            >
              {filter === "all"
                ? "All"
                : filter === "valid"
                  ? "Ready"
                  : "Needs Attention"}
            </button>
          ))}
        </div>
      </div>

      <div className="min-w-0">
        <table
          role="table"
          aria-label="Validation rows"
          className="block w-full min-w-0 border-collapse text-left text-sm text-brand-text xl:table xl:table-fixed"
        >
          <thead
            role="rowgroup"
            className="sr-only border-b border-brand-border bg-brand-surface text-[11px] font-bold uppercase tracking-wider text-brand-text/65 xl:not-sr-only xl:table-header-group"
          >
            <tr role="row">
              <th
                role="columnheader"
                scope="col"
                className="w-[7%] px-3 py-3.5"
              >
                Row
              </th>
              <th
                role="columnheader"
                scope="col"
                className="w-[29%] px-3 py-3.5"
              >
                Question
              </th>
              <th role="columnheader" scope="col" className="px-3 py-3.5">
                Certification
              </th>
              <th role="columnheader" scope="col" className="px-3 py-3.5">
                Category
              </th>
              <th role="columnheader" scope="col" className="px-3 py-3.5">
                Type
              </th>
              <th role="columnheader" scope="col" className="px-3 py-3.5">
                Image
              </th>
              <th role="columnheader" scope="col" className="px-3 py-3.5">
                Status
              </th>
            </tr>
          </thead>

          <tbody role="rowgroup" className="block xl:table-row-group">
            {rows.map((row) => (
              <ImportRow key={row.id} row={row} />
            ))}
          </tbody>
        </table>
      </div>

      {rows.length === 0 && (
        <div className="border-t border-brand-border p-8 text-center text-sm text-brand-text/65">
          No rows match this filter.
        </div>
      )}

      <div className="flex flex-col gap-3 border-t border-brand-border bg-brand-surface/25 px-4 py-3.5 text-xs text-brand-text/75 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:text-sm">
        <span>
          {rowsTotal} row{rowsTotal === 1 ? "" : "s"} in this view
          {visibleErrorCount > 0
            ? ` · ${visibleErrorCount} visible error${
                visibleErrorCount === 1 ? "" : "s"
              }`
            : ""}
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Previous preview page"
            disabled={page === 1 || busy}
            onClick={() => void onPage(Math.max(1, page - 1))}
            className="inline-flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-white px-3 py-1.5 text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </button>

          <span className="min-w-12 text-center font-semibold text-brand-text">
            {page} / {pageCount}
          </span>

          <button
            type="button"
            aria-label="Next preview page"
            disabled={page === pageCount || busy}
            onClick={() => void onPage(Math.min(pageCount, page + 1))}
            className="inline-flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-white px-3 py-1.5 text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function ImportRow({ row }: { row: QuestionImportRow }) {
  return (
    <>
      <tr
        role="row"
        className="grid min-w-0 gap-1 border-t border-brand-border px-4 py-3.5 align-top transition-colors first:border-t-0 hover:bg-brand-surface/35 xl:table-row xl:border-t xl:p-0"
      >
        <td
          role="cell"
          data-label="Row"
          className="grid min-w-0 grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-2 py-1 text-left font-bold text-brand-primary wrap-anywhere before:text-xs before:font-semibold before:text-brand-text/60 before:content-[attr(data-label)] xl:table-cell xl:px-3 xl:py-4 xl:before:content-none"
        >
          {row.row_number}
        </td>

        <td
          role="cell"
          data-label="Question"
          className="grid min-w-0 grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-2 py-1 text-left font-medium wrap-anywhere before:text-xs before:font-semibold before:text-brand-text/60 before:content-[attr(data-label)] xl:table-cell xl:px-3 xl:py-4 xl:before:content-none"
        >
          {row.question_text ?? "—"}
        </td>

        <td
          role="cell"
          data-label="Certification"
          className="grid min-w-0 grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-2 py-1 text-left wrap-anywhere before:text-xs before:font-semibold before:text-brand-text/60 before:content-[attr(data-label)] xl:table-cell xl:px-3 xl:py-4 xl:before:content-none"
        >
          {row.certification_code ?? "—"}
        </td>

        <td
          role="cell"
          data-label="Category"
          className="grid min-w-0 grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-2 py-1 text-left wrap-anywhere before:text-xs before:font-semibold before:text-brand-text/60 before:content-[attr(data-label)] xl:table-cell xl:px-3 xl:py-4 xl:before:content-none"
        >
          {row.category_name ?? "Uncategorized"}
        </td>

        <td
          role="cell"
          data-label="Type"
          className="grid min-w-0 grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-2 py-1 text-left wrap-anywhere before:text-xs before:font-semibold before:text-brand-text/60 before:content-[attr(data-label)] xl:table-cell xl:px-3 xl:py-4 xl:before:content-none"
        >
          {typeLabel(row.question_type)}
        </td>

        <td
          role="cell"
          data-label="Image"
          className="grid min-w-0 grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-2 py-1 text-left wrap-anywhere before:text-xs before:font-semibold before:text-brand-text/60 before:content-[attr(data-label)] xl:table-cell xl:px-3 xl:py-4 xl:before:content-none"
        >
          {row.image_filename ?? "—"}
        </td>

        <td
          role="cell"
          data-label="Status"
          className="grid min-w-0 grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-2 py-1 text-left wrap-anywhere before:text-xs before:font-semibold before:text-brand-text/60 before:content-[attr(data-label)] xl:table-cell xl:px-3 xl:py-4 xl:before:content-none"
        >
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${rowStatusClasses(
              row.status,
            )}`}
          >
            {rowStatusLabel(row.status)}
          </span>
        </td>
      </tr>

      {row.issues.length > 0 && (
        <tr
          role="row"
          className="block min-w-0 border-t border-brand-border/70 bg-brand-surface/35 xl:table-row"
        >
          <td
            role="cell"
            colSpan={7}
            className="block min-w-0 px-4 py-3 xl:table-cell xl:px-4"
          >
            <div className="space-y-2">
              {row.issues.map((issue, index) => (
                <RowIssue key={`${issue.code}-${index}`} issue={issue} />
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function RowIssue({ issue }: { issue: QuestionImportIssue }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      {issue.severity === "error" ? (
        <XCircle
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0 text-red-700"
        />
      ) : (
        <AlertTriangle
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0 text-amber-800"
        />
      )}

      <p className="text-brand-text/90">
        <span className="font-bold text-brand-text">{issue.code}</span>
        {" — "}
        {issue.message}
      </p>
    </div>
  );
}

function ImportActions({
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
