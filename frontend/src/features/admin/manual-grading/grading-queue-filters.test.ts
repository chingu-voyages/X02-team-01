import { describe, expect, it } from "vitest";
import type { PendingManualResponse } from "@/types/exam-api.types";
import { defaultQueueViewFilters as defaults, filterQueue, queueExamOptions, queueFeedbackGroup } from "./grading-queue-filters";

function item(id: string, overrides: Partial<PendingManualResponse> = {}): PendingManualResponse {
  return { attempt_id: id, question_version_id: id, response_type: "short_answer", learner_name: "Test learner", learner_email: null, question_preview: "Explain", submitted_at: "2026-11-26T10:00:00Z", max_points: 3, ...overrides };
}

const older = item("a", { exam_name: "Showcase", certification_name: "CS-100", question_text: "Binary search with sorted input", ai_feedback_state: "ready", ai_suggested_score: 0 });
const newer = item("b", { exam_name: "Showcase", certification_name: "CS-200", learner_name: "Other learner", submitted_at: "2026-11-27T10:00:00Z", ai_feedback_state: "processing" });
const legacy = item("c", { submitted_at: null, response_type: "essay" });
const rows = [older, newer, legacy];

describe("grading queue filters", () => {
  it("searches complete question text, exam, certification and learner without case sensitivity", () => {
    expect(filterQueue(rows, { ...defaults, search: "  BINARY CS-100 " })).toEqual([older]);
    expect(filterQueue(rows, { ...defaults, search: "other learner showcase" })).toEqual([newer]);
    expect(filterQueue(rows, { ...defaults, search: "missing" })).toEqual([]);
    expect(filterQueue([item("d", { learner_email: "sample@example.test" })], { ...defaults, search: "sample@" })).toHaveLength(1);
  });
  it("groups exams by certification and snapshot name and supports legacy entries", () => {
    const options = queueExamOptions(rows);
    expect(options).toHaveLength(3);
    const option = options.find((entry) => entry.label === "Showcase — CS-100")!;
    expect(filterQueue(rows, { ...defaults, exam: option.value, feedback: "ready" })).toEqual([older]);
    expect(filterQueue(rows, { ...defaults, exam: option.value, feedback: "waiting" })).toEqual([]);
  });
  it("distinguishes missing, waiting, withheld and manual feedback", () => {
    expect(queueFeedbackGroup(older)).toBe("ready");
    expect(queueFeedbackGroup(newer)).toBe("waiting");
    expect(queueFeedbackGroup(legacy)).toBe("manual");
    expect(queueFeedbackGroup(item("x"))).toBe("unknown");
    expect(queueFeedbackGroup(item("x", { ai_feedback_state: "unavailable" }))).toBe("manual");
    expect(queueFeedbackGroup(item("x", { ai_feedback_state: "deferred" }))).toBe("withheld");
    expect(queueFeedbackGroup(item("x", { ai_feedback_state: "not_submitted" }))).toBe("withheld");
    expect(queueFeedbackGroup(item("x", { ai_feedback_state: "pending" }))).toBe("waiting");
  });
  it("sorts deterministically, keeps invalid dates last and never mutates input", () => {
    const invalid = item("d", { submitted_at: "invalid" });
    const tied = item("z");
    const input = Object.freeze([older, newer, legacy, invalid, tied]);
    expect(filterQueue(input, defaults)).toEqual([newer, older, tied, legacy, invalid]);
    expect(filterQueue(input, { ...defaults, sort: "oldest" })).toEqual([older, tied, newer, legacy, invalid]);
    expect(input[0]).toBe(older);
  });
});
