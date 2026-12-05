import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api-client";
import { practiceExamDeletionProblem } from "./practiceExamDeletionProblem";

describe("practiceExamDeletionProblem", () => {
  const examId = "exam-123";

  it("protects exams that have learner attempts", () => {
    const result = practiceExamDeletionProblem(
      new ApiError(409, "Conflict", {
        code: "PRACTICE_EXAM_HAS_ATTEMPTS",
      }),
      examId,
    );

    expect(result.protectExam).toBe(true);
    expect(result.problem).toMatchObject({
      area: "delete",
      examId,
      title: "Exam cannot be deleted",
    });
  });

  it.each([
    ["PRACTICE_EXAM_PUBLISHED", "Exam is published"],
    ["PRACTICE_EXAM_CONFIGURATION_CONFLICT", "This exam has changed"],
    ["PRACTICE_EXAM_DELETE_CONFLICT", "Exam cannot be deleted"],
  ])("requires a refresh after %s", (code, title) => {
    const result = practiceExamDeletionProblem(
      new ApiError(409, "Conflict", { code }),
      examId,
    );

    expect(result.protectExam).toBe(false);
    expect(result.problem).toMatchObject({
      area: "delete",
      examId,
      title,
      refreshList: true,
    });
  });

  it("handles an exam that no longer exists", () => {
    const result = practiceExamDeletionProblem(
      new ApiError(404, "Not found"),
      examId,
    );

    expect(result.problem.title).toBe("Exam not found");
    expect(result.problem.refreshList).toBe(true);
    expect(result.protectExam).toBe(false);
  });

  it("preserves permission-denied feedback", () => {
    const result = practiceExamDeletionProblem(
      new ApiError(403, "Forbidden"),
      examId,
    );

    expect(result.problem.title).toBe("Access denied");
    expect(result.protectExam).toBe(false);
  });

  it("does not assume deletion succeeded after a network failure", () => {
    const result = practiceExamDeletionProblem(
      new TypeError("Connection lost"),
      examId,
    );

    expect(result.problem.title).toBe("Could not confirm deletion");
    expect(result.problem.refreshList).toBe(true);
    expect(result.protectExam).toBe(false);
  });
});
