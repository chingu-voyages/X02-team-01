import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDemoSession } from "@/features/auth/AuthProvider";
import { ApiError } from "@/lib/api-client";
import {
  getWrittenResponseDetail,
  submitManualGrade,
} from "@/lib/manual-grading-api";
import type { WrittenResponseDetail } from "@/types/exam-api.types";

import { useManualReview } from "./useManualReview";

const { mockHandleError } = vi.hoisted(() => ({
  mockHandleError: vi.fn(),
}));

vi.mock("@/features/auth/AuthProvider", () => ({
  useDemoSession: vi.fn(),
}));

vi.mock("@/lib/manual-grading-api", () => ({
  getWrittenResponseDetail: vi.fn(),
  submitManualGrade: vi.fn(),
}));

const attemptId = "11111111-1111-4111-8111-111111111111";
const questionVersionId = "22222222-2222-4222-8222-222222222222";

const detail: WrittenResponseDetail = {
  attempt_id: attemptId,
  question_version_id: questionVersionId,
  response_type: "short_answer",
  question_text: "Explain the difference.",
  learner_response: "They differ in scope.",
  expected_answer: "One is narrower.",
  max_points: 2,
  criteria_markdown: null,
  rubric: [{ position: 1, name: "Accuracy", points: 2 }],
  current_grade: null,
  history: [],
  provisional_ai_feedback: {
    available: false,
    label: "Provisional AI feedback",
    content: null,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useDemoSession).mockReturnValue({
    token: "token",
    role: "administrator",
    ready: true,
    handleError: mockHandleError,
  } as ReturnType<typeof useDemoSession>);
  vi.mocked(getWrittenResponseDetail).mockResolvedValue(detail);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useManualReview", () => {
  it("loads written response detail and validates score input", async () => {
    const { result } = renderHook(() =>
      useManualReview(attemptId, questionVersionId),
    );

    await waitFor(() => expect(result.current.state.status).toBe("ready"));

    await act(async () => {
      await result.current.recordGrade("", "");
    });
    expect(result.current.submitError).toBe(
      "Enter a whole number from 0 to 2.",
    );
    expect(submitManualGrade).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.recordGrade("1.5", "");
    });
    expect(result.current.submitError).toBe(
      "Enter a whole number from 0 to 2.",
    );
  });

  it("submits valid grades, announces revised vs graded action, and reloads", async () => {
    vi.mocked(submitManualGrade)
      .mockResolvedValueOnce({
        attempt_id: attemptId,
        question_version_id: questionVersionId,
        outcome: "manually_graded",
        score: 2,
        max_points: 2,
        feedback: null,
        grader_role: "administrator",
        action: "graded",
      })
      .mockResolvedValueOnce({
        attempt_id: attemptId,
        question_version_id: questionVersionId,
        outcome: "manually_graded",
        score: 1,
        max_points: 2,
        feedback: "Adjusted",
        grader_role: "administrator",
        action: "revised",
      });

    const { result } = renderHook(() =>
      useManualReview(attemptId, questionVersionId),
    );
    await waitFor(() => expect(result.current.state.status).toBe("ready"));

    await act(async () => {
      await result.current.recordGrade("2", "   ");
    });
    expect(submitManualGrade).toHaveBeenLastCalledWith(
      "token",
      attemptId,
      questionVersionId,
      2,
      null,
    );
    expect(result.current.success).toBe("Final grade recorded: 2/2.");

    await act(async () => {
      await result.current.recordGrade("1", "  Adjusted  ");
    });
    expect(submitManualGrade).toHaveBeenLastCalledWith(
      "token",
      attemptId,
      questionVersionId,
      1,
      "Adjusted",
    );
    expect(result.current.success).toBe("Grade revised to 1/2.");
  });

  it("handles load/submit errors and 401 session expiration", async () => {
    const unauthorized = new ApiError(401, "Expired");
    vi.mocked(getWrittenResponseDetail)
      .mockRejectedValueOnce(new Error("Load failed"))
      .mockResolvedValueOnce(detail);

    const { result } = renderHook(() =>
      useManualReview(attemptId, questionVersionId),
    );
    await waitFor(() => expect(result.current.state.status).toBe("error"));

    act(() => {
      result.current.retry();
    });
    await waitFor(() => expect(result.current.state.status).toBe("ready"));

    vi.mocked(submitManualGrade).mockRejectedValueOnce(unauthorized);
    await act(async () => {
      await result.current.recordGrade("2", "");
    });
    expect(mockHandleError).toHaveBeenCalledWith(unauthorized);
  });
});
