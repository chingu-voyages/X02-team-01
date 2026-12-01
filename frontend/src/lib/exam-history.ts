import { apiRequest } from "@/shared/api/api-client";
import type { ExamHistory, ExamHistoryAttempt, HistoryResult } from "@/types/exam-history.types";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const timestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function invalid(): never {
  throw new Error("Unexpected exam history received.");
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function uuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

function timestamp(value: unknown): value is string | null {
  return value === null || (typeof value === "string" && timestampPattern.test(value) && Number.isFinite(Date.parse(value)));
}

function parseResult(row: Record<string, unknown>): HistoryResult {
  if (row.result_status === "finalized") {
    if (typeof row.score_percent !== "number" || !Number.isFinite(row.score_percent) ||
        row.score_percent < 0 || row.score_percent > 100 || typeof row.passed !== "boolean") return invalid();
    return { result_status: "finalized", score_percent: row.score_percent, passed: row.passed };
  }
  if ((row.result_status !== "pending_manual_grading" && row.result_status !== "not_assessed" && row.result_status !== "unavailable") ||
      row.score_percent !== null || row.passed !== null) return invalid();
  return { result_status: row.result_status, score_percent: null, passed: null };
}

export function parseExamHistory(payload: unknown): ExamHistory {
  if (!record(payload) || !Array.isArray(payload.attempts)) return invalid();
  const seen = new Set<string>();
  const attempts = payload.attempts.map((row: unknown): ExamHistoryAttempt => {
    if (!record(row) || !uuid(row.attempt_id) || seen.has(row.attempt_id.toLowerCase()) ||
        (row.practice_exam_id !== null && !uuid(row.practice_exam_id)) ||
        typeof row.certification_name !== "string" || !row.certification_name.trim() ||
        (row.name !== null && typeof row.name !== "string") || !timestamp(row.submitted_at)) return invalid();
    seen.add(row.attempt_id.toLowerCase());
    // Only expose the history fields; never carry unexpected answer content.
    return {
      attempt_id: row.attempt_id,
      practice_exam_id: row.practice_exam_id,
      certification_name: row.certification_name,
      name: row.name,
      submitted_at: row.submitted_at,
      ...parseResult(row),
    };
  });
  // The server orders by full timestamp precision and a stable UUID tie-break.
  // Keep that order for equal millisecond timestamps, and put unknown dates last.
  attempts.sort((a, b) => {
    if (a.submitted_at === null) return b.submitted_at === null ? 0 : 1;
    if (b.submitted_at === null) return -1;
    return Date.parse(b.submitted_at) - Date.parse(a.submitted_at);
  });
  return { attempts };
}

export async function getExamHistory(accessToken: string, signal?: AbortSignal): Promise<ExamHistory> {
  const payload = await apiRequest<unknown>("/exams/history", accessToken, { method: "GET", signal });
  return parseExamHistory(payload);
}
