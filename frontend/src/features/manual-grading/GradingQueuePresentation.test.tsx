import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PendingManualResponse } from "@/types/exam-api.types";
import GradingQueueResults from "./GradingQueueResults";
import GradingQueueCard from "./GradingQueueCard";

const ready: PendingManualResponse = {
  attempt_id: "a",
  question_version_id: "b",
  response_type: "short_answer",
  learner_name: "Example learner",
  learner_email: null,
  question_preview: "Binary search",
  exam_name: "Showcase",
  certification_name: "CS-100",
  submitted_at: "2026-11-26T10:00:00Z",
  max_points: 3,
  ai_feedback_state: "ready",
  ai_suggested_score: 0,
};

afterEach(cleanup);

describe("grading queue cards and summary", () => {
  it("shows the zero score as provisional only when explicitly permitted", () => {
    const { rerender } = render(<ul><GradingQueueCard item={ready} canSeeAiScore /></ul>);
    expect(screen.getByText("0 / 3")).toBeInTheDocument();
    expect(screen.getByText("AI suggested score · Provisional")).toBeInTheDocument();
    expect(screen.getByText("Not an official grade")).toBeInTheDocument();
    expect(screen.getByText("Showcase · CS-100")).toBeInTheDocument();
    expect(screen.getByText(/^Submitted /)).toHaveAttribute("datetime", ready.submitted_at);
    rerender(<ul><GradingQueueCard item={ready} canSeeAiScore={false} /></ul>);
    expect(screen.queryByText("0 / 3")).toBeNull();
    expect(screen.queryByText("AI suggested score · Provisional")).toBeNull();
    expect(screen.getByText("AI feedback ready")).toBeInTheDocument();
  });

  it("distinguishes pending, processing, manual-only and unknown states", () => {
    render(<ul>
      <GradingQueueCard item={{ ...ready, ai_feedback_state: "pending" }} canSeeAiScore />
      <GradingQueueCard item={{ ...ready, ai_feedback_state: "processing" }} canSeeAiScore />
      <GradingQueueCard item={{ ...ready, ai_feedback_state: "unavailable" }} canSeeAiScore />
      <GradingQueueCard item={{ ...ready, ai_feedback_state: null, submitted_at: null }} canSeeAiScore />
      <GradingQueueCard item={{ ...ready, ai_feedback_state: "deferred" }} canSeeAiScore />
    </ul>);
    for (const label of ["Awaiting AI feedback", "Generating feedback", "Manual review only", "AI status unavailable", "Feedback withheld", "Submission date unavailable"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.queryByText("0 / 3")).toBeNull();
  });

  it("keeps the summary scoped to the loaded response type before local filtering", async () => {
    const user = userEvent.setup();
    const items: PendingManualResponse[] = [ready, { ...ready, attempt_id: "c", question_preview: "Queue operations", ai_feedback_state: "pending", ai_suggested_score: null }];
    render(<GradingQueueResults items={items} canSeeAiScore typeFiltered={false} resetType={vi.fn()} refresh={vi.fn()} />);
    const summary = screen.getByRole("region", { name: "Grading queue summary" });
    expect(within(summary).getByText("Awaiting review").closest("div")).toHaveTextContent("2");
    expect(screen.getByText("0 / 3")).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: "Search responses" }), "Queue operations");
    expect(screen.getByText("Showing 1 of 2 responses")).toBeInTheDocument();
    expect(within(summary).getByText("Awaiting review").closest("div")).toHaveTextContent("2");
    expect(screen.queryByText("0 / 3")).toBeNull();
  });
});
