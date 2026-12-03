import { describe, expect, it } from "vitest";
import type { PendingManualResponse } from "@/types/exam-api.types";
import { queueSubmittedDate, queueSuggestedScore, queueSummary } from "./grading-queue-presentation";

const item: PendingManualResponse = {
  attempt_id: "a",
  question_version_id: "b",
  response_type: "short_answer",
  learner_name: null,
  learner_email: null,
  question_preview: "Sample question",
  submitted_at: null,
  max_points: 3,
  ai_feedback_state: "ready",
  ai_suggested_score: 0,
};

describe("grading queue presentation", () => {
  it("preserves zero and only displays bounded integer scores for ready short answers to administrators", () => {
    expect(queueSuggestedScore(item, true)).toBe(0);
    expect(queueSuggestedScore(item, false)).toBeNull();
    expect(queueSuggestedScore({ ...item, ai_suggested_score: 3 }, true)).toBe(3);
    for (const score of [null, undefined, -1, 4, 1.5, NaN, Infinity]) {
      expect(queueSuggestedScore({ ...item, ai_suggested_score: score }, true)).toBeNull();
    }
    expect(queueSuggestedScore({ ...item, max_points: 0 }, true)).toBeNull();
    expect(queueSuggestedScore({ ...item, response_type: "essay" }, true)).toBeNull();
    for (const state of ["pending", "processing", "unavailable", "deferred", "not_submitted", null, undefined] as const) {
      expect(queueSuggestedScore({ ...item, ai_feedback_state: state }, true)).toBeNull();
    }
  });

  it("counts all states without classifying unknown or withheld feedback as a failure", () => {
    expect(queueSummary([
      item,
      { ...item, ai_feedback_state: "pending" },
      { ...item, ai_feedback_state: "processing" },
      { ...item, ai_feedback_state: "unavailable" },
      { ...item, response_type: "essay" },
      { ...item, ai_feedback_state: "deferred" },
      { ...item, ai_feedback_state: null },
    ])).toEqual({ total: 7, ready: 1, waiting: 2, manual: 2, withheld: 1, unknown: 1 });
    expect(queueSummary([])).toEqual({ total: 0, ready: 0, waiting: 0, manual: 0, withheld: 0, unknown: 0 });
  });

  it("handles missing and invalid submission dates", () => {
    expect(queueSubmittedDate(null)).toBeNull();
    expect(queueSubmittedDate("invalid")).toBeNull();
    expect(queueSubmittedDate("2026-11-26T10:00:00Z")).toBeTruthy();
  });
});
