import { describe, expect, it } from "vitest";
import { formatScorePercent } from "./format-score-percent";

describe("formatScorePercent", () => {
  it.each([
    { score: 0, label: "0%" },
    { score: 16.6667, label: "17%" },
    { score: 33.3333, label: "33%" },
    { score: 49.5, label: "50%" },
    { score: 69.9999, label: "70%" },
    { score: 66.6667, label: "67%" },
    { score: 75, label: "75%" },
    { score: 85.7143, label: "86%" },
    { score: 100, label: "100%" },
    { score: null, label: "—" },
  ])("formats $score as $label", ({ score, label }) => {
    expect(formatScorePercent(score)).toBe(label);
  });
});
