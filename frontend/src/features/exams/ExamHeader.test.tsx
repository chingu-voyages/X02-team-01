import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import ExamHeader from "./ExamHeader";

describe("ExamHeader", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the category eyebrow and two-tone question counter", () => {
    render(
      <ExamHeader
        categoryTitle="Agile Fundamentals"
        questionIndex={11}
        totalQuestions={25}
        submittedCount={8}
      />,
    );

    expect(screen.getByText("Agile Fundamentals · Practice Exam")).toBeTruthy();

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toContain("Question 12");
    expect(heading.textContent).toContain("of 25");
    expect(screen.queryByRole("button", { name: /flag|bookmark/i })).toBeNull();
  });

  it("calculates progress from submitted answers rather than the current question", () => {
    const { rerender } = render(
      <ExamHeader questionIndex={11} totalQuestions={25} submittedCount={8} />,
    );

    expect(
      screen
        .getByRole("progressbar", { name: "Progress" })
        .getAttribute("aria-valuenow"),
    ).toBe("32");
    expect(screen.getByText("32%")).toBeTruthy();

    rerender(
      <ExamHeader questionIndex={0} totalQuestions={25} submittedCount={8} />,
    );
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
      "32",
    );

    rerender(
      <ExamHeader questionIndex={0} totalQuestions={25} submittedCount={9} />,
    );
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
      "36",
    );
  });

  it("moves focus to the heading when questionIndex changes after initial mount", () => {
    const { rerender } = render(
      <ExamHeader
        categoryTitle="Agile Fundamentals"
        questionIndex={0}
        totalQuestions={25}
        submittedCount={0}
      />,
    );

    const heading = screen.getByRole("heading", { level: 1 });
    expect(document.activeElement).not.toBe(heading);

    rerender(
      <ExamHeader
        categoryTitle="Agile Fundamentals"
        questionIndex={1}
        totalQuestions={25}
        submittedCount={0}
      />,
    );

    expect(document.activeElement).toBe(heading);
  });
});
