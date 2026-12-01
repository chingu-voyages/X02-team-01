import { ApiError } from "@/shared/api/api-client";
import { getQuestionImportRows } from "@/features/admin/question-import/api/question-import-api";
import type {
  QuestionImportBatchStatus,
  QuestionImportRow,
  QuestionImportRowStatus,
} from "@/features/admin/question-import/types/question-import-api.types";

export type Step = "select" | "preview" | "complete";
export type RowFilter = "all" | "valid" | "invalid";
export type ConfirmationAction = "cancel" | "replace" | null;

export interface IssueGroup {
  key: string;
  code: string;
  message: string;
  valuePreview: string | null;
  count: number;
  rowNumbers: number[];
}

export interface ImportDiagnostics {
  missingImageNames: string[];
  issueGroups: IssueGroup[];
}

export const importPageSize = 50;

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (
      error.detail &&
      typeof error.detail === "object" &&
      "message" in error.detail &&
      typeof (error.detail as { message?: unknown }).message === "string"
    ) {
      return (error.detail as { message: string }).message;
    }
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong.";
}

export function isXlsxFile(file: File): boolean {
  return file.name.toLowerCase().endsWith(".xlsx");
}

export function typeLabel(value: string | null): string {
  if (value === "multiple_choice") return "Multiple Choice";
  if (value === "short_answer") return "Short Answer";
  return "—";
}

export function rowStatusLabel(status: QuestionImportRowStatus): string {
  if (status === "valid") return "Ready";
  if (status === "invalid") return "Needs Attention";
  if (status === "imported") return "Imported";
  if (status === "failed") return "Failed";
  return "Pending";
}

export function rowStatusClasses(status: QuestionImportRowStatus): string {
  if (status === "valid" || status === "imported") {
    return "border border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (status === "invalid" || status === "failed") {
    return "border border-red-200 bg-red-50 text-red-800";
  }
  return "border border-brand-border bg-brand-surface/70 text-brand-text/85";
}

export function importStatusLabel(status: QuestionImportBatchStatus): string {
  if (status === "imported") return "Imported";
  if (status === "ready") return "Ready to Import";
  if (status === "invalid") return "Needs Attention";
  if (status === "validating") return "Validating";
  if (status === "importing") return "Importing";
  if (status === "failed") return "Failed";
  if (status === "cancelled") return "Cancelled";
  return "Uploaded";
}

export function importStatusClasses(status: QuestionImportBatchStatus): string {
  if (status === "imported") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (status === "ready") {
    return "border-brand-secondary bg-brand-surface text-brand-primary";
  }
  if (status === "invalid" || status === "failed") {
    return "border-red-200 bg-red-50 text-red-800";
  }
  if (status === "cancelled") {
    return "border-brand-border bg-brand-surface/80 text-brand-text/70";
  }
  return "border-brand-accent/40 bg-brand-accent-tint text-amber-950";
}

export function importActionLabel(status: QuestionImportBatchStatus): string {
  if (status === "ready") return "Continue";
  if (status === "invalid") return "Review";
  return "View";
}

export function formatImportDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Unknown date";
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function groupIssues(rows: QuestionImportRow[]): IssueGroup[] {
  const groups = new Map<string, IssueGroup>();

  for (const row of rows) {
    for (const issue of row.issues) {
      if (issue.severity !== "error") continue;

      const key = [issue.code, issue.message, issue.value_preview ?? ""].join(
        "|",
      );

      const existing = groups.get(key);
      if (existing) {
        existing.count += 1;
        if (!existing.rowNumbers.includes(row.row_number)) {
          existing.rowNumbers.push(row.row_number);
        }
        continue;
      }

      groups.set(key, {
        key,
        code: issue.code,
        message: issue.message,
        valuePreview: issue.value_preview,
        count: 1,
        rowNumbers: [row.row_number],
      });
    }
  }

  return Array.from(groups.values()).sort(
    (left, right) => right.count - left.count,
  );
}

export async function collectDiagnostics(
  token: string,
  batchId: string,
): Promise<ImportDiagnostics> {
  const invalidRows: QuestionImportRow[] = [];
  let page = 1;
  let total = 0;

  do {
    const response = await getQuestionImportRows(token, batchId, {
      row_status: "invalid",
      page,
      page_size: 100,
    });

    invalidRows.push(...response.items);
    total = response.total;
    page += 1;
  } while ((page - 1) * 100 < total);

  const imageNames = new Set<string>();
  for (const row of invalidRows) {
    for (const issue of row.issues) {
      if (issue.code === "MISSING_IMAGE_FILE" && issue.asset_filename) {
        imageNames.add(issue.asset_filename);
      }
    }
  }

  return {
    missingImageNames: Array.from(imageNames).sort((left, right) =>
      left.localeCompare(right),
    ),
    issueGroups: groupIssues(invalidRows),
  };
}

export function isRecoverableStatus(
  status: QuestionImportBatchStatus,
): boolean {
  return ["uploaded", "invalid", "ready", "failed"].includes(status);
}
