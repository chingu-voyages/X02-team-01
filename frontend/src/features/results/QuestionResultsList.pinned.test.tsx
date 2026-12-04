import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { QuestionResult } from "@/types/exam-api.types";
import type { ReviewQuestion } from "@/types/exam-review.types";
import QuestionResultsList from "./QuestionResultsList";
import { buildQuestionBreakdown } from "./question-breakdown";

const attemptId = "11111111-1111-4111-8111-111111111111";
const graded: QuestionResult = {
  attempt_id: attemptId,
  question_version_id: "22222222-2222-4222-8222-222222222222",
  position: 2,
  question_text: "Full recorded question text",
  response_type: "essay",
  outcome: "manually_graded",
  status: "graded",
  points_earned: 2,
  max_points: 3,
  feedback: "Recorded reviewer feedback",
  learner_response: "Recorded response",
};
const pinned: ReviewQuestion[] = [
  { question_version_id: graded.question_version_id, position: 2, preview: "Short preview", status: "manually_graded" },
  { question_version_id: "33333333-3333-4333-8333-333333333333", position: 1, preview: "Original question without a grade", status: "unanswered" },
];

afterEach(cleanup);

describe("Pinned Question Breakdown", () => {
  it("includes an ungraded pinned question without inventing a score and preserves the recorded grade", async () => {
    const user = userEvent.setup();
    render(<QuestionResultsList questions={[graded]} reviewAttemptId={attemptId} reviewQuestions={pinned} questionCount={2} />);
    const cards = screen.getAllByRole("listitem");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText("Original question without a grade")).toBeVisible();
    expect(within(cards[0]).queryByText(/^Score:/)).not.toBeInTheDocument();
    expect(within(cards[0]).getByRole("link", { name: "Review question 1" })).toHaveAttribute("href", `/exams/${attemptId}/review/questions/${pinned[1].question_version_id}`);
    expect(within(cards[1]).getByText("Full recorded question text")).toBeVisible();
    expect(within(cards[1]).getByText("Score: 2/3")).toBeVisible();
    expect(within(cards[1]).getByText(/Recorded reviewer feedback/)).toBeVisible();
    await user.selectOptions(screen.getByRole("combobox"), "unanswered");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Showing 1 of 2 questions");
  });

  it("does not join foreign, duplicate or mismatched grades onto pinned questions", () => {
    for (const results of [
      [{ ...graded, attempt_id: "another-attempt" }],
      [graded, graded],
      [{ ...graded, position: 1 }],
      [{ ...graded, outcome: "correct" }],
    ]) {
      const result = buildQuestionBreakdown(results, attemptId, pinned, 2);
      expect(result.questions).toHaveLength(2);
      expect(result.questions[1].points_earned).toBeNull();
      expect(result.questions[1].feedback).toBeNull();
    }
  });

  it("preserves legacy result rows but does not claim a partial pinned list is complete", () => {
    for (const list of [undefined, [], [pinned[0]], [pinned[0], pinned[0]]]) {
      expect(buildQuestionBreakdown([graded], attemptId, list, 2)).toEqual({ questions: [graded], complete: false });
    }
  });
});
