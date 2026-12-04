import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { QuestionResult } from "@/types/exam-api.types";
import QuestionResultsList from "./QuestionResultsList";

const attemptId = "11111111-1111-4111-8111-111111111111";
const versionId = "22222222-2222-4222-8222-222222222222";
const question: QuestionResult = {
  attempt_id: attemptId,
  question_version_id: versionId,
  position: 3,
  question_text: "Explain your answer.",
  response_type: "short_answer",
  outcome: "ungraded",
  status: "pending_manual_grading",
  points_earned: 0,
  max_points: 3,
  feedback: null,
  learner_response: "Recorded answer",
};

afterEach(cleanup);

describe("Question breakdown detail entry", () => {
  it("links the original question even while manual grading is pending", () => {
    render(<QuestionResultsList questions={[question]} reviewAttemptId={attemptId} />);
    expect(screen.getByRole("link", { name: "Review question 3" })).toHaveAttribute(
      "href", `/exams/${attemptId}/review/questions/${versionId}`,
    );
    expect(screen.getByText("Awaiting manual review")).toBeInTheDocument();
    expect(screen.queryByText(/^Score:/)).not.toBeInTheDocument();
  });

  it("does not invent a review destination when the parent has not enabled review", () => {
    render(<QuestionResultsList questions={[question]} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it.each([
    { attempt_id: "33333333-3333-4333-8333-333333333333" },
    { question_version_id: "not-a-uuid" },
  ])("does not link mismatched or invalid question identifiers: %o", (overrides) => {
    render(<QuestionResultsList questions={[{ ...question, ...overrides }]} reviewAttemptId={attemptId} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
