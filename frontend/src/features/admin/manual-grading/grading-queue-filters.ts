import type { PendingManualResponse } from "@/types/exam-api.types";

export type QueueFeedbackFilter = "all" | "ready" | "waiting" | "manual" | "withheld" | "unknown";
export type QueueSort = "newest" | "oldest";
export type QueueViewFilters = {
  search: string;
  exam: string;
  feedback: QueueFeedbackFilter;
  sort: QueueSort;
};

export const defaultQueueViewFilters: QueueViewFilters = {
  search: "",
  exam: "",
  feedback: "all",
  sort: "newest",
};

export function queueFeedbackGroup(item: PendingManualResponse): Exclude<QueueFeedbackFilter, "all"> {
  if (item.response_type === "essay") return "manual";
  switch (item.ai_feedback_state) {
    case "ready": return "ready";
    case "pending":
    case "processing": return "waiting";
    case "unavailable": return "manual";
    case "deferred":
    case "not_submitted": return "withheld";
    default: return "unknown";
  }
}

function examKey(item: PendingManualResponse): string {
  return JSON.stringify([item.certification_name?.trim() || "", item.exam_name?.trim() || ""]);
}

export function queueExamOptions(items: readonly PendingManualResponse[]) {
  const options = new Map<string, string>();
  for (const item of items) {
    const label = item.exam_name?.trim() || "Exam name unavailable";
    const certification = item.certification_name?.trim();
    options.set(examKey(item), certification ? `${label} — ${certification}` : label);
  }
  return Array.from(options, ([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label) || a.value.localeCompare(b.value));
}

function timestamp(value: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function filterQueue(items: readonly PendingManualResponse[], filters: QueueViewFilters) {
  const terms = filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (filters.exam && examKey(item) !== filters.exam) return false;
    if (filters.feedback !== "all" && queueFeedbackGroup(item) !== filters.feedback) return false;
    const searchable = [
      item.question_preview, item.question_text, item.learner_name,
      item.learner_email, item.exam_name, item.certification_name,
    ].filter(Boolean).join(" ").toLowerCase();
    return terms.every((term) => searchable.includes(term));
  }).sort((a, b) => {
    const left = timestamp(a.submitted_at);
    const right = timestamp(b.submitted_at);
    // Unknown dates always go last, regardless of direction.
    if (left === null && right !== null) return 1;
    if (right === null && left !== null) return -1;
    if (left !== null && right !== null && left !== right) {
      return filters.sort === "newest" ? right - left : left - right;
    }
    return a.attempt_id.localeCompare(b.attempt_id) || a.question_version_id.localeCompare(b.question_version_id);
  });
}
