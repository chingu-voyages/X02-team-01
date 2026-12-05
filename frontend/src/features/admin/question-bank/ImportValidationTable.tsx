"use client";

import { AlertTriangle, ChevronLeft, ChevronRight, XCircle } from "lucide-react";
import type {
  QuestionImportBatch,
  QuestionImportIssue,
  QuestionImportRow,
} from "@/types/question-import-api.types";
import { type RowFilter, rowStatusClasses, rowStatusLabel, typeLabel } from "@/lib/import-utils";

export default function ValidationPreview({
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
