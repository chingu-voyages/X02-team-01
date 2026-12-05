"use client";

import type { ChangeEvent, DragEvent } from "react";
import { AlertTriangle, ImagePlus, Trash2 } from "lucide-react";
import ImportCatalogResolution from "@/features/questions/ImportCatalogResolution";
import type { ApiError } from "@/lib/api-client";
import type { ImportCatalogConfirmation } from "@/lib/question-import-catalog-api";
import type {
  QuestionImportBatch,
  QuestionImportPublishResponse,
  QuestionImportRow,
} from "@/types/question-import-api.types";
import type { IssueGroup, RowFilter } from "@/lib/import-utils";
import ValidationPreview from "./ImportValidationTable";
import ImportActions from "./ImportBatchActions";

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
