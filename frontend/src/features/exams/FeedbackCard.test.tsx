import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import FeedbackCard from "./FeedbackCard";
import type { FeedbackEntry } from "@/types/exam-api.types";

afterEach(cleanup);

function buildFeedback(overrides: Partial<FeedbackEntry> = {}): FeedbackEntry {
  return {
    is_correct: false,
    feedback_released: true,
    correct_option_ids: ["opt-b", "opt-c"],
    explanation: "Explicit parameters and return values improve testability.",
    ...overrides,
  } as FeedbackEntry;
}

describe("FeedbackCard", () => {
  it("shows the missed-selection heading and count when a multi-answer question is partially correct", () => {
    render(
      <FeedbackCard
        isShortAnswer={false}
        isMultiple={true}
        selectedOptionIds={["opt-b"]}
        feedback={buildFeedback()}
      />,
    );

    expect(
      screen.getByText("Incorrect answer — not all correct answers selected."),
    ).toBeTruthy();
    expect(
      screen.getByText("You selected 1 of 2 correct answers."),
    ).toBeTruthy();
    expect(
      screen.getByText(/Explicit parameters and return values improve testability./),
    ).toBeTruthy();
  });

  it("shows the standard incorrect heading when all correct answers were selected alongside an extra wrong option", () => {
    render(
      <FeedbackCard
        isShortAnswer={false}
        isMultiple={true}
        selectedOptionIds={["opt-a", "opt-b", "opt-c"]}
        feedback={buildFeedback()}
      />,
    );

    expect(screen.getByText("Incorrect answer.")).toBeTruthy();
    expect(screen.queryByText(/You selected \d+ of \d+ correct answers\./)).toBeNull();
  });

  it("keeps single-answer incorrect feedback unchanged", () => {
    render(
      <FeedbackCard
        isShortAnswer={false}
        isMultiple={false}
        selectedOptionIds={["opt-a"]}
        feedback={buildFeedback({ correct_option_ids: ["opt-b"] })}
      />,
    );

    expect(screen.getByText("Incorrect answer.")).toBeTruthy();
    expect(screen.queryByText(/not all correct answers selected/)).toBeNull();
  });
});