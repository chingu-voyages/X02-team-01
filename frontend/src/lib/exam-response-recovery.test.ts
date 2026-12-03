import { describe, expect, it } from "vitest";
import type { ExamAttempt } from "@/types/exam-api.types";
import { buildAnswerSubmission, findConfirmedSubmission } from "./exam-response";

function lockedAttempt(): ExamAttempt {
  return {
    attempt_id: "attempt-a", certification_id: "cert", status: "in_progress",
    recovery_revision: 6, current_position: 1, question_count: 1,
    questions: [{
      id: "question-a", position: 1, question_text: "Example question",
      question_type: "multiple_choice", allows_multiple_answers: true,
      difficulty: "easy", images: [], options: [],
      response: {
        question_version_id: "question-a", selected_option_ids: ["a", "b"],
        text_response: null, is_submitted: true, answered_at: "2026-12-03T00:00:00Z",
      },
    }],
  };
}

const invalidCases: Array<[string, (attempt: ExamAttempt) => void]> = [
  ["another attempt", (attempt) => { attempt.attempt_id = "attempt-b"; }],
  ["another question version", (attempt) => { attempt.questions[0].response!.question_version_id = "question-b"; }],
  ["unsubmitted draft", (attempt) => { attempt.questions[0].response!.is_submitted = false; }],
  ["different choices", (attempt) => { attempt.questions[0].response!.selected_option_ids = ["a", "c"]; }],
  ["different text", (attempt) => { attempt.questions[0].response!.text_response = "Other answer"; }],
  ["unchanged revision", (attempt) => { attempt.recovery_revision = 5; }],
  ["skipped revision", (attempt) => { attempt.recovery_revision = 7; }],
  ["missing revision", (attempt) => { delete attempt.recovery_revision; }],
  ["completed attempt", (attempt) => { attempt.status = "submitted"; }],
];

describe("JHEP-235 authoritative submission reconciliation", () => {
  it("matches equivalent choices without mutating their order", () => {
    const latest = lockedAttempt();
    const answer = buildAnswerSubmission("multiple_choice", "", ["b", "a"]);
    expect(findConfirmedSubmission(latest, "attempt-a", "question-a", 5, answer)).toBe(latest.questions[0].response);
    expect(answer.selected_option_ids).toEqual(["b", "a"]);
    expect(latest.questions[0].response?.selected_option_ids).toEqual(["a", "b"]);
  });

  it("matches a locked choice when the resume API omits null text", () => {
    const latest = lockedAttempt();
    const saved = latest.questions[0].response!;
    Reflect.deleteProperty(saved, "text_response");
    const answer = buildAnswerSubmission("multiple_choice", "", ["b", "a"]);
    expect(findConfirmedSubmission(latest, "attempt-a", "question-a", 5, answer)).toBe(saved);
    // A real empty string is not equivalent to an absent text response.
    saved.text_response = "";
    expect(findConfirmedSubmission(latest, "attempt-a", "question-a", 5, answer)).toBeNull();
  });

  it.each(["short_answer", "essay"] as const)("handles omitted options but rejects missing %s text", (type) => {
    const latest = lockedAttempt();
    const question = latest.questions[0];
    question.question_type = type;
    const saved = question.response!;
    const answer = buildAnswerSubmission(type, "My answer", []);
    Reflect.deleteProperty(saved, "selected_option_ids");
    saved.text_response = "My answer";
    expect(findConfirmedSubmission(latest, "attempt-a", "question-a", 5, answer)).toBe(saved);
    Reflect.deleteProperty(saved, "text_response");
    expect(findConfirmedSubmission(latest, "attempt-a", "question-a", 5, answer)).toBeNull();
  });

  it.each(["short_answer", "essay"] as const)("matches %s using its submission text contract", (type) => {
    const latest = lockedAttempt();
    const question = latest.questions[0];
    question.question_type = type;
    const answer = buildAnswerSubmission(type, "  Answer  ", []);
    question.response!.selected_option_ids = null;
    question.response!.text_response = type === "essay" ? "  Answer  " : "Answer";
    expect(findConfirmedSubmission(latest, "attempt-a", "question-a", 5, answer)).toBe(question.response);
    question.response!.text_response = type === "essay" ? "Answer" : "Other answer";
    expect(findConfirmedSubmission(latest, "attempt-a", "question-a", 5, answer)).toBeNull();
  });

  it.each(invalidCases)("rejects %s", (_name, mutate) => {
    const latest = lockedAttempt();
    mutate(latest);
    const answer = buildAnswerSubmission("multiple_choice", "", ["b", "a"]);
    expect(findConfirmedSubmission(latest, "attempt-a", "question-a", 5, answer)).toBeNull();
  });
});
