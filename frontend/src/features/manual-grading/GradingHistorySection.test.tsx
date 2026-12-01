import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import GradingHistorySection from "./GradingHistorySection";

afterEach(cleanup);

describe("GradingHistorySection", () => {
  it("renders empty message when no grades exist", () => {
    render(<GradingHistorySection history={[]} />);

    expect(
      screen.getByText("No grades have been recorded yet."),
    ).toBeInTheDocument();
  });

  it("renders table rows for recorded grading events", () => {
    render(
      <GradingHistorySection
        history={[
          {
            grader_role: "contributor",
            action: "graded",
            score: 2,
            max_points: 3,
            feedback: null,
            created_at: "2026-11-26T10:00:00Z",
          },
          {
            grader_role: "administrator",
            action: "revised",
            score: 3,
            max_points: 3,
            feedback: "Updated",
            created_at: "2026-11-27T11:30:00Z",
          },
        ]}
      />,
    );

    expect(screen.getByText("graded")).toBeInTheDocument();
    expect(screen.getByText("contributor")).toBeInTheDocument();
    expect(screen.getByText("2/3")).toBeInTheDocument();
    expect(screen.getByText("revised")).toBeInTheDocument();
    expect(screen.getByText("administrator")).toBeInTheDocument();
    expect(screen.getByText("3/3")).toBeInTheDocument();
  });
});
