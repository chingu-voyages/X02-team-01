import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { QuestionResult } from "@/types/exam-api.types";
import QuestionResultsList from "./QuestionResultsList";

const attemptId = "11111111-1111-4111-8111-111111111111";
const questions: QuestionResult[] = [
  ["correct", "graded", 1, "Correct answer"],
  ["incorrect", "graded", 0, "Incorrect answer"],
  ["unanswered", "graded", 0, "Unanswered question"],
  ["ungraded", "pending_manual_grading", 0, "Pending response"],
  ["manually_graded", "graded", 2, "Manually reviewed response"],
  ["ungradable", "unavailable", 0, "Unavailable response"],
].map(([outcome, status, points, text], index) => ({
  attempt_id: attemptId,
  question_version_id: `22222222-2222-4222-8222-22222222222${index}`,
  position: index + 1,
  question_text: String(text),
  response_type: index >= 3 ? "essay" : "multiple_choice",
  outcome: String(outcome),
  status: status as QuestionResult["status"],
  points_earned: Number(points),
  max_points: index >= 3 ? 3 : 1,
  feedback: index === 4 ? "Reviewer feedback" : null,
  learner_response: index === 3 || index === 4 ? "Recorded answer" : null,
}));

afterEach(cleanup);

describe("Question Breakdown status controls", () => {
  it("filters each persisted outcome while keeping the original cards and totals", async () => {
    const user = userEvent.setup();
    render(<QuestionResultsList questions={questions} reviewAttemptId={attemptId} />);
    const filter = screen.getByRole("combobox", { name: "Filter by status" });
    expect(screen.getByRole("status")).toHaveTextContent("Showing 6 of 6 questions");
    const statuses = ["correct", "incorrect", "unanswered", "pending_manual_grading", "manually_graded", "unavailable"];
    for (const [index, status] of statuses.entries()) {
      await user.selectOptions(filter, status);
      const cards = screen.getAllByRole("listitem");
      expect(cards).toHaveLength(1);
      expect(within(cards[0]).getByText(questions[index].question_text)).toBeVisible();
      expect(within(cards[0]).getByRole("link", { name: `Review question ${index + 1}` })).toBeVisible();
      expect(screen.getByRole("status")).toHaveTextContent("Showing 1 of 6 questions");
    }
    await user.selectOptions(filter, "all");
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
  });

  it("preserves the pending response and manual feedback without inventing a score", async () => {
    const user = userEvent.setup();
    render(<QuestionResultsList questions={questions} reviewAttemptId={attemptId} />);
    const filter = screen.getByRole("combobox", { name: "Filter by status" });
    await user.selectOptions(filter, "pending_manual_grading");
    expect(screen.getByText("Awaiting manual review")).toBeVisible();
    expect(screen.queryByText(/^Score:/)).not.toBeInTheDocument();
    await user.selectOptions(filter, "manually_graded");
    expect(screen.getByText(/Reviewer feedback/)).toBeVisible();
    expect(screen.getByText("Score: 2/3")).toBeVisible();
    expect(screen.getByText("Partial credit")).toBeVisible();
  });

  it("can recover from an empty filter and does not expose controls for legacy callers", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<QuestionResultsList questions={[questions[0]]} reviewAttemptId={attemptId} />);
    await user.selectOptions(screen.getByRole("combobox"), "unavailable");
    expect(screen.getByText("No questions match this status.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Show all questions" }));
    expect(screen.getByText("Correct answer")).toBeVisible();
    rerender(<QuestionResultsList questions={[questions[0]]} />);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});
