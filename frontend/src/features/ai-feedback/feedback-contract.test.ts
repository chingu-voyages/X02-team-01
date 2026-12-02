import { describe, expect, it } from "vitest";
import { parseAiFeedback } from "./feedback-contract";

const ready = { state: "ready", provisional_score: 1, max_points: 2, strengths: "Good start", improvements: "Add detail" };
const criteria = [{ position: 1, awarded_points: 1, max_points: 2 }];

describe("AI feedback response boundary", () => {
  it.each(["deferred", "pending", "processing", "unavailable", "not_submitted"])("drops hidden feedback in %s", (state) => {
    expect(parseAiFeedback({ ...ready, state, criteria }, "learner")).toEqual({ state });
  });
  it.each(["learner", "reviewer"] as const)("strips private scoring data from %s output", (audience) => {
    const guidance = { state: "ready", improvements: "Add detail" };
    expect(parseAiFeedback({ ...ready, criteria, input_digest: "private" }, audience)).toEqual(guidance);
    expect(parseAiFeedback(guidance, audience)).toEqual(guidance);
    expect(parseAiFeedback({ ...guidance, improvements: "" }, audience)).toEqual({ ...guidance, improvements: "" });
    expect(() => parseAiFeedback({ state: "ready" }, audience)).toThrow();
  });
  it("keeps a valid administrator breakdown", () => {
    expect(parseAiFeedback({ ...ready, criteria }, "administrator")).toEqual({ ...ready, criteria });
  });
  it.each([null, {}, { ...ready, criteria, state: "final" }, { ...ready, criteria, provisional_score: true }, { ...ready, criteria, provisional_score: 3 }, { ...ready, criteria, max_points: 0 }, { ...ready, criteria, strengths: null }, { ...ready, criteria, improvements: "x".repeat(601) }])("rejects invalid feedback %#", (value) => {
    expect(() => parseAiFeedback(value, "administrator")).toThrow();
  });
  it.each([undefined, [], [{ ...criteria[0], awarded_points: 2 }], [...criteria, ...criteria]])("rejects invalid reviewer criteria %#", (value) => {
    expect(() => parseAiFeedback({ ...ready, criteria: value }, "administrator")).toThrow();
  });
});
