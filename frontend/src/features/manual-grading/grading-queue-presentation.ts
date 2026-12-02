import type { PendingManualResponse } from "@/types/exam-api.types";
import { queueFeedbackGroup } from "./grading-queue-filters";

export function queueSummary(items: readonly PendingManualResponse[]) {
  const counts = { total: items.length, ready: 0, waiting: 0, manual: 0, withheld: 0, unknown: 0 };
  for (const item of items) counts[queueFeedbackGroup(item)] += 1;
  return counts;
}

export function queueSuggestedScore(item: PendingManualResponse, canSeeAiScore: boolean): number | null {
  const score = item.ai_suggested_score;
  if (!canSeeAiScore || item.response_type !== "short_answer" || item.ai_feedback_state !== "ready" ||
      typeof score !== "number" || !Number.isSafeInteger(score) ||
      !Number.isSafeInteger(item.max_points) || item.max_points <= 0 ||
      score < 0 || score > item.max_points) return null;
  return score;
}

export function queueSubmittedDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}
