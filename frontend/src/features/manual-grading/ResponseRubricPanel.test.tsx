import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { WrittenResponseDetail } from "@/types/exam-api.types";

import ResponseRubricPanel from "./ResponseRubricPanel";

afterEach(cleanup);

const baseDetail: WrittenResponseDetail = {
  attempt_id: "11111111-1111-4111-8111-111111111111",
  question_version_id: "22222222-2222-4222-8222-222222222222",
  response_type: "essay",
  question_text: "Compare TCP and UDP.",
  learner_response: "TCP is connection-oriented.",
  expected_answer: "Mention handshake and reliability.",
  max_points: 4,
  criteria_markdown: null,
  rubric: [
    { position: 1, name: "Handshake", points: 2 },
    { position: 2, name: "Reliability", points: 2 },
  ],
  current_grade: null,
  history: [],
  provisional_ai_feedback: {
    available: false,
    label: "Provisional AI feedback",
    content: null,
  },
};

describe("ResponseRubricPanel", () => {
  it("renders question, learner response, expected answer, and rubric items", () => {
    render(<ResponseRubricPanel detail={baseDetail} />);

    expect(screen.getByText("Compare TCP and UDP.")).toBeInTheDocument();
    expect(screen.getByText("TCP is connection-oriented.")).toBeInTheDocument();
    expect(
      screen.getByText("Mention handshake and reliability."),
    ).toBeInTheDocument();
    expect(screen.getByText("Scoring criteria")).toBeInTheDocument();
    expect(screen.getByText("1. Handshake")).toBeInTheDocument();
    expect(screen.getByText("2. Reliability")).toBeInTheDocument();
    expect(screen.getAllByText("+2")).toHaveLength(2);
  });

  it("shows fallback text when expected answer and rubric are empty", () => {
    render(
      <ResponseRubricPanel
        detail={{ ...baseDetail, expected_answer: null, rubric: [] }}
      />,
    );

    expect(
      screen.getByText("No expected answer is configured."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Scoring criteria")).not.toBeInTheDocument();
  });
});
