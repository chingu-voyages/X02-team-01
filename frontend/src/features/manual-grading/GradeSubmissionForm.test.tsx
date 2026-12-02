import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { WrittenResponseDetail } from "@/types/exam-api.types";

import GradeSubmissionForm from "./GradeSubmissionForm";

afterEach(cleanup);

const baseDetail: WrittenResponseDetail = {
  attempt_id: "11111111-1111-4111-8111-111111111111",
  question_version_id: "22222222-2222-4222-8222-222222222222",
  response_type: "short_answer",
  question_text: "Prompt",
  learner_response: "Answer",
  expected_answer: null,
  max_points: 3,
  criteria_markdown: null,
  rubric: [],
  current_grade: null,
  history: [],
  provisional_ai_feedback: {
    available: false,
    label: "AI",
    content: null,
  },
};

describe("GradeSubmissionForm", () => {
  it("submits score and feedback values and displays status messages", async () => {
    const onSubmitGrade = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <GradeSubmissionForm
        detail={baseDetail}
        submitting={false}
        submitError={null}
        success="Final grade recorded: 3/3."
        onSubmitGrade={onSubmitGrade}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Record final grade" }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText("Score (0–3)"), "3");
    await user.type(screen.getByLabelText("Feedback (optional)"), "Great job");
    await user.click(
      screen.getByRole("button", { name: "Submit final grade" }),
    );

    expect(onSubmitGrade).toHaveBeenCalledWith("3", "Great job");
    expect(screen.getByText("Final grade recorded: 3/3.")).toBeInTheDocument();
  });

  it.each(["short_answer", "essay"] as const)(
    "treats an ungraded %s row as awaiting its first human grade",
    (responseType) => {
      render(
        <GradeSubmissionForm
          detail={{
            ...baseDetail,
            response_type: responseType,
            current_grade: {
              outcome: "ungraded",
              points_earned: 0,
              feedback: null,
              graded_by_id: null,
              grader_role: null,
              max_points: 1,
              graded_at: null,
            },
          }}
          submitting={false}
          submitError={null}
          success={null}
          onSubmitGrade={vi.fn()}
        />,
      );

      expect(
        screen.getByRole("heading", { name: "Record final grade" }),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Current:/)).not.toBeInTheDocument();
      expect(screen.queryByText(/unknown reviewer/)).not.toBeInTheDocument();
      expect(screen.getByLabelText("Score (0–3)")).toHaveValue(null);
      expect(screen.getByLabelText("Feedback (optional)")).toHaveValue("");
    },
  );

  it("shows revise heading, current grade summary, and disabled state while saving", () => {
    render(
      <GradeSubmissionForm
        detail={{
          ...baseDetail,
          current_grade: {
            outcome: "manually_graded",
            points_earned: 2,
            feedback: null,
            graded_by_id: null,
            grader_role: "contributor",
            max_points: 3,
            graded_at: "2026-11-26T10:00:00Z",
          },
        }}
        submitting={true}
        submitError="Save failed"
        success={null}
        onSubmitGrade={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Revise final grade" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Current: 2/3 by contributor")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Save failed");
  });
});
