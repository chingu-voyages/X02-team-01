import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ResultCard from "./ResultCard";

describe("ResultCard", () => {
  afterEach(() => {
    cleanup();
  });

  it("keeps a rounded display separate from the backend pass/fail outcome", () => {
    render(
      <ResultCard scorePercent={69.9999} correctCount={7} incorrectCount={3}
        isPassed={false} passingScorePercent={70} />,
    );
    expect(screen.getAllByText("70%", { exact: true })).toHaveLength(2);
    expect(screen.getAllByText("Not passed", { exact: true })).toHaveLength(2);
    expect(screen.queryByText("Passed", { exact: true })).toBeNull();
  });

  it("rounds provisional scores without implying a final result", () => {
    render(
      <ResultCard scorePercent={66.6667} correctCount={2} incorrectCount={1}
        isPassed={null} passingScorePercent={70} isGradingComplete={false}
        pendingManualGradingCount={1} />,
    );
    expect(screen.getByText("Provisional score: 67% (not final)")).toBeTruthy();
    expect(screen.queryByText("Passed", { exact: true })).toBeNull();
    expect(screen.queryByText("Not passed", { exact: true })).toBeNull();
  });

  it("renders header metadata, derived total questions, and next step actions", async () => {
    const user = userEvent.setup();
    const onReviewAnswers = vi.fn();

    render(
      <ResultCard
        scorePercent={80}
        correctCount={20}
        incorrectCount={5}
        isPassed={false}
        passingScorePercent={85}
        categoryTitle="Scrum Master"
        onReviewAnswers={onReviewAnswers}
      />,
    );

    expect(screen.getByText("Scrum Master · Practice Exam")).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Practice exam complete" }),
    ).toBeTruthy();

    // Total questions derived from correctCount + incorrectCount (20 + 5 = 25)
    expect(screen.getByText("25")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Review Answers" }));
    expect(onReviewAnswers).toHaveBeenCalledTimes(1);
  });
});
