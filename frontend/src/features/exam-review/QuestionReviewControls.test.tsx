import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { reviewStatuses } from "@/types/exam-review.types";
import QuestionReviewControls, { type ReviewStatusFilter } from "./QuestionReviewControls";

afterEach(cleanup);

const questions = [...reviewStatuses, "incorrect" as const].map((status) => ({ status }));

function Harness() {
  const [filter, setFilter] = useState<ReviewStatusFilter>("all");
  return (
    <QuestionReviewControls
      questions={questions}
      filter={filter}
      onFilterChange={setFilter}
      headingId="breakdown-controls-heading"
      heading="Questions"
    />
  );
}

describe("QuestionReviewControls", () => {
  it("shows all six persisted status counts and keeps totals when filtering", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(screen.getByRole("heading", { name: "Questions" })).toHaveAttribute("id", "breakdown-controls-heading");
    const labels = ["Correct", "Incorrect", "Unanswered", "Pending Grading", "Manually graded", "Not graded"];
    for (const label of labels) {
      const term = screen.getByText(label, { selector: "dt", exact: true });
      expect(term.nextElementSibling).toHaveTextContent(label === "Incorrect" ? "2" : "1");
    }
    const filter = screen.getByRole("combobox", { name: "Filter by status" });
    expect(screen.getByRole("status")).toHaveTextContent("Showing 7 of 7 questions");
    await user.selectOptions(filter, "incorrect");
    expect(screen.getByRole("status")).toHaveTextContent("Showing 2 of 7 questions");
    expect(screen.getByText("Correct", { selector: "dt" }).nextElementSibling).toHaveTextContent("1");
    await user.selectOptions(filter, "all");
    expect(screen.getByRole("status")).toHaveTextContent("Showing 7 of 7 questions");
  });

  it("shows zero counts and an accessible filter for an empty list", () => {
    render(<QuestionReviewControls questions={[]} filter="all" onFilterChange={() => {}} headingId="empty-review-heading" />);
    expect(screen.getByRole("status")).toHaveTextContent("Showing 0 of 0 questions");
    expect(screen.getByRole("combobox", { name: "Filter by status" })).toHaveValue("all");
  });
});
