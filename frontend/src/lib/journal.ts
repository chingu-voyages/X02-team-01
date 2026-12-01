import { ApiError, apiRequest } from "@/shared/api/api-client";
import { questionReviewHref } from "@/lib/exam-question-review";
import { reviewUuidPattern } from "@/lib/exam-review";
import { reviewStatuses } from "@/types/exam-review.types";
import type { ReviewStatus } from "@/types/exam-review.types";
import type { SavedQuestion, SavedQuestionPage, SavedQuestionState } from "@/types/journal.types";

export const journalPageSize = 20;
// Keep untrusted return parameters bounded and on a page boundary.
const maxJournalOffset = 1_000_000;

function invalid(): never {
  throw new Error("Unexpected answer journal response.");
}
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function uuid(value: unknown): value is string {
  return typeof value === "string" && reviewUuidPattern.test(value);
}
function integer(value: unknown, minimum = 0): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= minimum;
}
function text(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
function timestamp(value: unknown): value is string {
  return typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(Date.parse(value));
}

export function parseJournalOffset(value: string | null | undefined): number {
  if (!value || !/^\d+$/.test(value)) return 0;
  const offset = Number(value);
  return integer(offset) && offset <= maxJournalOffset && offset % journalPageSize === 0 ? offset : 0;
}
export function journalReturnHref(offset = 0): string {
  const safeOffset = parseJournalOffset(String(offset));
  return safeOffset === 0 ? "/journal" : `/journal?offset=${safeOffset}`;
}
export function withJournalReturn(href: string, offset = 0): string {
  // Callers supply only canonical questionReviewHref values, never a return URL.
  return `${href}?from=journal&journalOffset=${parseJournalOffset(String(offset))}`;
}
export function journalReviewHref(entry: SavedQuestion, offset = 0): string {
  return withJournalReturn(questionReviewHref(entry.attempt_id, entry.question_version_id), offset);
}
export function formatJournalDate(value: string | null): string {
  if (!timestamp(value)) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(new Date(value));
}

export function parseSavedQuestionState(payload: unknown): SavedQuestionState {
  if (!record(payload)) return invalid();
  if (payload.saved === false && payload.entry_id === null && payload.saved_at === null) {
    return { saved: false, entry_id: null, saved_at: null };
  }
  if (payload.saved === true && uuid(payload.entry_id) && timestamp(payload.saved_at)) {
    return { saved: true, entry_id: payload.entry_id, saved_at: payload.saved_at };
  }
  return invalid();
}

export function parseSavedQuestionPage(payload: unknown, offset: number, limit = journalPageSize): SavedQuestionPage {
  if (!record(payload) || !Array.isArray(payload.items) || !integer(payload.total) ||
      payload.offset !== offset || payload.limit !== limit || !integer(offset) ||
      !integer(limit, 1) || limit > 100 || payload.items.length > limit || payload.items.length > payload.total) return invalid();
  const items = payload.items.map((item: unknown): SavedQuestion => {
    if (!record(item) || !uuid(item.id) || !uuid(item.attempt_id) || !uuid(item.question_version_id) ||
        !integer(item.position, 1) || !integer(item.question_count, 1) || item.position > item.question_count ||
        !text(item.preview) || !text(item.source_exam_name) || !text(item.certification_name) ||
        !timestamp(item.saved_at) || (item.submitted_at !== null && !timestamp(item.submitted_at)) ||
        (item.question_type !== "multiple_choice" && item.question_type !== "short_answer" && item.question_type !== "essay") ||
        !reviewStatuses.some((status) => status === item.status)) return invalid();
    // Explicit projection: a preview is never an answer-key or response DTO.
    return {
      id: item.id, attempt_id: item.attempt_id, question_version_id: item.question_version_id,
      position: item.position, question_count: item.question_count, preview: item.preview,
      question_type: item.question_type, source_exam_name: item.source_exam_name,
      certification_name: item.certification_name, submitted_at: item.submitted_at,
      saved_at: item.saved_at, status: item.status as ReviewStatus,
    };
  });
  if (new Set(items.map((item) => item.id.toLowerCase())).size !== items.length ||
      new Set(items.map((item) => `${item.attempt_id}:${item.question_version_id}`.toLowerCase())).size !== items.length) return invalid();
  return { items, total: payload.total, limit, offset };
}

function savedStatePath(attemptId: string, versionId: string): string {
  if (!uuid(attemptId) || !uuid(versionId)) return invalid();
  return `/journal/attempts/${encodeURIComponent(attemptId)}/questions/${encodeURIComponent(versionId)}`;
}
export async function getJournal(token: string, offset = 0, signal?: AbortSignal): Promise<SavedQuestionPage> {
  if (!integer(offset)) return invalid();
  const payload = await apiRequest<unknown>(`/journal?limit=${journalPageSize}&offset=${offset}`, token, { method: "GET", signal });
  return parseSavedQuestionPage(payload, offset);
}
export async function getSavedQuestionState(attemptId: string, versionId: string, token: string, signal?: AbortSignal): Promise<SavedQuestionState> {
  return parseSavedQuestionState(await apiRequest<unknown>(savedStatePath(attemptId, versionId), token, { method: "GET", signal }));
}
export async function saveJournalQuestion(attemptId: string, versionId: string, token: string, signal?: AbortSignal): Promise<SavedQuestionState> {
  const result = parseSavedQuestionState(await apiRequest<unknown>(savedStatePath(attemptId, versionId), token, { method: "PUT", signal }));
  if (!result.saved) return invalid();
  return result;
}
export async function removeJournalQuestion(attemptId: string, versionId: string, token: string, signal?: AbortSignal): Promise<void> {
  await apiRequest<void>(savedStatePath(attemptId, versionId), token, { method: "DELETE", signal });
}
export async function removeJournalEntry(entryId: string, token: string, signal?: AbortSignal): Promise<void> {
  if (!uuid(entryId)) return invalid();
  await apiRequest<void>(`/journal/${encodeURIComponent(entryId)}`, token, { method: "DELETE", signal });
}

export function journalError(error: unknown, mutation = false): { message: string; retryable: boolean } {
  if (error instanceof ApiError) {
    if (error.status === 401) return { message: "Your session has expired. Please sign in again.", retryable: false };
    if ([403, 404, 422].includes(error.status)) return { message: "This saved question is unavailable for your account. Return to your journal or exam history.", retryable: false };
    if (error.status === 409) return { message: "Only questions from completed exams can be saved. Return to exam history to choose a completed attempt.", retryable: false };
  }
  return { message: mutation
    ? "We could not confirm the change. Check the saved status before trying again."
    : "Unable to load your saved questions. Please try again.", retryable: true };
}
