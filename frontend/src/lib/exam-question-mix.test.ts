import { describe, expect, it } from "vitest";
import { savedQuestionMixSummary, validateQuestionMix } from "./exam-question-mix";

describe("exact exam question mix", () => {
  it.each([
    ["20", "3", "2", 15], ["10", "0", "0", 10], ["3", "3", "0", 0],
    ["3", "0", "3", 0], ["100", "50", "50", 0],
  ])("calculates the remainder for %s/%s/%s", (total, short, essay, mc) => {
    const result = validateQuestionMix(String(total), String(short), String(essay));
    expect(result.error).toBe("");
    expect(result.counts?.multiple_choice).toBe(mc);
  });
  it.each(["", "-1", "1.5", "1e2", "true", "101", "9007199254740992"])("rejects %s rather than coercing it", (value) => {
    expect(validateQuestionMix("10", value, "0").counts).toBeNull();
    expect(validateQuestionMix("10", "0", value).counts).toBeNull();
  });
  it("never shows a negative remainder", () => {
    const result = validateQuestionMix("5", "4", "2");
    expect(result.counts).toBeNull();
    expect(result.error).toContain("exceeding 5");
  });
  it("preserves automatic legacy configuration instead of inventing zero counts", () => {
    expect(savedQuestionMixSummary({ question_count: 10 })).toBe("Automatic mix (existing exam)");
    expect(savedQuestionMixSummary({ question_count: 10, short_answer_count: null, essay_count: null })).toBe("Automatic mix (existing exam)");
    expect(savedQuestionMixSummary({ question_count: 10, short_answer_count: 0, essay_count: 0 })).toBe("10 multiple choice, 0 short answers, 0 essays");
    expect(savedQuestionMixSummary({ question_count: 10, short_answer_count: 0 })).toBe("Question mix unavailable");
  });
});
