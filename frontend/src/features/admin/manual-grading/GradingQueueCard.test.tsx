import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import GradingQueueCard from "./GradingQueueCard";

afterEach(cleanup);

describe("GradingQueueCard", () => {
  it("renders response type, learner name, points, preview, and review link", () => {
    render(
      <ul>
        <GradingQueueCard
          item={{
            attempt_id: "11111111-1111-4111-8111-111111111111",
            question_version_id: "22222222-2222-4222-8222-222222222222",
            response_type: "essay",
            learner_email: "learner@example.com",
            learner_name: "Ada Lovelace",
            question_preview: "Describe the analytical engine.",
            submitted_at: "2026-11-26T10:00:00Z",
            max_points: 5,
          }}
        />
      </ul>,
    );

    expect(screen.getByText("Essay")).toBeInTheDocument();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("5 points")).toBeInTheDocument();
    expect(
      screen.getByText("Describe the analytical engine."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Review response" }),
    ).toHaveAttribute(
      "href",
      "/admin/manual-grading/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222",
    );
  });

  it("falls back to email or generic Learner label and singular point", () => {
    const { rerender } = render(
      <ul>
        <GradingQueueCard
          item={{
            attempt_id: "11111111-1111-4111-8111-111111111111",
            question_version_id: "22222222-2222-4222-8222-222222222222",
            response_type: "short_answer",
            learner_email: "only-email@example.com",
            learner_name: null,
            question_preview: "Short prompt",
            submitted_at: null,
            max_points: 1,
          }}
        />
      </ul>,
    );

    expect(screen.getByText("Short answer")).toBeInTheDocument();
    expect(screen.getByText("only-email@example.com")).toBeInTheDocument();
    expect(screen.getByText("1 point")).toBeInTheDocument();

    rerender(
      <ul>
        <GradingQueueCard
          item={{
            attempt_id: "11111111-1111-4111-8111-111111111111",
            question_version_id: "22222222-2222-4222-8222-222222222222",
            response_type: "short_answer",
            learner_email: null,
            learner_name: null,
            question_preview: "Short prompt",
            submitted_at: null,
            max_points: 1,
          }}
        />
      </ul>,
    );

    expect(screen.getByText("Learner")).toBeInTheDocument();
  });
});
