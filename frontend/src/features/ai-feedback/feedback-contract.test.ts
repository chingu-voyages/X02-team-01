import { describe, expect, it } from "vitest";
import { parseAiFeedback } from "./feedback-contract";

const ready = { state: "ready", provisional_score: 1, max_points: 2, strengths: "Good start", improvements: "Add detail" };
const criteria = [{ position: 1, awarded_points: 1, max_points: 2 }];

describe("AI feedback response boundary", () => {
  it.each(["deferred", "pending", "processing", "unavailable", "not_submitted"])("drops hidden feedback in %s", (state) => {
    expect(parseAiFeedback({ ...ready, state, criteria }, "learner")).toEqual({ state });
  });
  it("strips reviewer data and private metadata from learner output", () => {
    expect(parseAiFeedback({ ...ready, criteria, input_digest: "private" }, "learner")).toEqual(ready);
  });
  it("keeps a valid reviewer breakdown", () => {
    expect(parseAiFeedback({ ...ready, criteria }, "reviewer")).toEqual({ ...ready, criteria });
  });
  it.each([null, {}, { ...ready, state: "final" }, { ...ready, provisional_score: true }, { ...ready, provisional_score: 3 }, { ...ready, max_points: 0 }, { ...ready, strengths: null }, { ...ready, improvements: "x".repeat(601) }])("rejects invalid feedback %#", (value) => {
    expect(() => parseAiFeedback(value, "learner")).toThrow();
  });
  it.each([undefined, [], [{ ...criteria[0], awarded_points: 2 }], [...criteria, ...criteria]])("rejects invalid reviewer criteria %#", (value) => {
    expect(() => parseAiFeedback({ ...ready, criteria: value }, "reviewer")).toThrow();
  });
});
