import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { getExam, submitAnswer } from "@/lib/exam-api";
import { saveExamDraft } from "@/lib/exam-recovery-api";
import { submitExam } from "@/lib/exam-submission";
import type { ExamAttempt, ExamQuestion, ResponseBlock } from "@/types/exam-api.types";
import { useExamAttempt } from "./useExamAttempt";

const { replace, handleError } = vi.hoisted(() => ({ replace: vi.fn(), handleError: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/features/auth/AuthProvider", () => ({
  useDemoSession: () => ({ token: "token-a", ready: true, handleError }),
}));
vi.mock("@/lib/exam-api", () => ({ getExam: vi.fn(), submitAnswer: vi.fn(), setQuestionFlag: vi.fn() }));
vi.mock("@/lib/exam-recovery-api", () => ({ saveExamDraft: vi.fn(), saveExamPosition: vi.fn() }));
vi.mock("@/lib/exam-submission", () => ({ submitExam: vi.fn() }));

const attemptId = "attempt-a";
const questionId = "question-a";
const timestamp = "2026-12-03T00:00:00Z";
const counts = { question_count: 1, answered_count: 1, unanswered_count: 0 };
let server: ExamAttempt;

function fixture(type: ExamQuestion["question_type"] = "multiple_choice"): ExamAttempt {
  return {
    attempt_id: attemptId, certification_id: "cert", status: "in_progress",
    recovery_revision: 4, current_position: 1, question_count: 1,
    questions: [{
      id: questionId, position: 1, question_text: "Example question", question_type: type,
      allows_multiple_answers: type === "multiple_choice", difficulty: "easy", images: [],
      options: type === "multiple_choice" ? [
        { id: "a", position: 1, option_text: "A" },
        { id: "b", position: 2, option_text: "B" },
      ] : [],
    }],
  };
}
function conflict() {
  return new ApiError(409, "Progress changed", { code: "RECOVERY_REVISION_CONFLICT" });
}
function storedAnswer(selected: string[] | null, text: string | null, submitted: boolean): ResponseBlock {
  return {
    question_version_id: questionId, selected_option_ids: selected, text_response: text,
    is_submitted: submitted, answered_at: timestamp,
  };
}
async function load() {
  const hook = renderHook(() => useExamAttempt(attemptId));
  await waitFor(() => expect(hook.result.current.loadStatus).toBe("ready"));
  return hook;
}
function selectAnswer(result: Awaited<ReturnType<typeof load>>["result"], type: ExamQuestion["question_type"]) {
  act(() => {
    if (type === "short_answer") result.current.handleTextChange("  My answer  ");
    else {
      result.current.handleSelect("b");
      result.current.handleSelect("a");
    }
  });
}
function submittedFixture() {
  server = fixture();
  server.questions[0].response = storedAnswer(["a"], null, true);
  server.recovery_revision = 9;
}

beforeEach(() => {
  vi.resetAllMocks();
  server = fixture();
  vi.mocked(getExam).mockImplementation(async () => structuredClone(server));
  vi.mocked(saveExamDraft).mockImplementation(async (id, qid, answer, _token, _signal, expected) => {
    if (id !== attemptId || qid !== questionId || expected !== server.recovery_revision) throw conflict();
    const selected = answer.selected_option_ids ? [...answer.selected_option_ids].sort() : null;
    const text = answer.text_response?.trim() || null;
    server.questions[0].response = storedAnswer(selected, text, false);
    server.recovery_revision = (server.recovery_revision ?? 0) + 1;
    return { ...counts, ...server.questions[0].response, attempt_id: attemptId, recovery_revision: server.recovery_revision };
  });
});
afterEach(cleanup);

describe("JHEP-235 lost exam submission acknowledgements", () => {
  it.each(["multiple_choice", "short_answer"] as const)("reconciles a committed %s answer after a lost acknowledgement and conflict", async (type) => {
    server = fixture(type);
    vi.mocked(submitAnswer).mockImplementationOnce(async () => {
      // The first POST committed, but its response never reached the client.
      server.questions[0].response!.is_submitted = true;
      server.recovery_revision = 6;
      throw new Error("Lost acknowledgement");
    }).mockRejectedValueOnce(conflict());
    vi.mocked(submitExam).mockResolvedValueOnce({
      ...counts, attempt_id: attemptId, status: "submitted", submitted_at: timestamp,
      results_url: "/ignored", recovery_revision: 7,
    });
    const { result } = await load();
    selectAnswer(result, type);
    act(() => result.current.handleSubmit());
    await waitFor(() => expect(result.current.isSubmitting).toBe(false));
    expect(result.current.isSubmitted).toBe(false);
    expect(server.questions[0].response?.is_submitted).toBe(true);
    act(() => result.current.handleSubmit());
    await waitFor(() => expect(result.current.isSubmitting).toBe(false));

    const payload = type === "short_answer"
      ? { selected_option_ids: null, text_response: "My answer", expected_revision: 5 }
      : { selected_option_ids: ["b", "a"], text_response: null, expected_revision: 5 };
    expect(submitAnswer).toHaveBeenCalledTimes(2);
    expect(submitAnswer).toHaveBeenNthCalledWith(1, attemptId, questionId, payload, "token-a");
    expect(submitAnswer).toHaveBeenNthCalledWith(2, attemptId, questionId, payload, "token-a");
    expect(saveExamDraft).toHaveBeenCalledTimes(1);
    expect(result.current.isSubmitted).toBe(true);
    expect(result.current.currentFeedback?.feedback_released).toBe(false);
    expect(result.current.currentFeedback?.correct_option_ids ?? []).toEqual([]);
    await act(async () => result.current.handleFinish());
    expect(submitExam).toHaveBeenCalledExactlyOnceWith(attemptId, "token-a", 6);
    expect(replace).toHaveBeenCalledExactlyOnceWith(`/exams/${attemptId}/results`);
  });

  it("reconciles the same saved choice locked by another tab when null text is omitted", async () => {
    server.questions[0].allows_multiple_answers = false;
    server.questions[0].response = storedAnswer(["a"], null, false);
    Reflect.deleteProperty(server.questions[0].response!, "text_response");
    const { result } = await load();
    expect(result.current.currentSelected).toEqual(["a"]);

    vi.mocked(submitAnswer).mockImplementationOnce(async () => {
      // Another tab submitted the same saved answer after this tab loaded.
      server.questions[0].response!.is_submitted = true;
      server.recovery_revision = 5;
      throw conflict();
    });
    act(() => result.current.handleSubmit());
    await waitFor(() => expect(result.current.isSubmitting).toBe(false));

    expect(result.current.isSubmitted).toBe(true);
    expect(result.current.currentSelected).toEqual(["a"]);
    expect(result.current.submissionNotice).toBe("This answer was already submitted. The saved response is shown below.");
    expect(result.current.submitError).toBe("");
    expect(result.current.currentFeedback).toMatchObject({
      feedback_released: false, correct_option_ids: [],
    });
    expect(result.current.saveState.pendingCount).toBe(0);
    expect(getExam).toHaveBeenCalledTimes(2);
    expect(submitAnswer).toHaveBeenCalledExactlyOnceWith(attemptId, questionId,
      { selected_option_ids: ["a"], text_response: null, expected_revision: 4 }, "token-a");
    expect(saveExamDraft).not.toHaveBeenCalled();
    vi.mocked(submitExam).mockResolvedValueOnce({
      ...counts, attempt_id: attemptId, status: "submitted", submitted_at: timestamp,
      results_url: "/ignored", recovery_revision: 6,
    });
    await act(async () => result.current.handleFinish());
    expect(submitExam).toHaveBeenCalledExactlyOnceWith(attemptId, "token-a", 5);
    expect(replace).toHaveBeenCalledExactlyOnceWith(`/exams/${attemptId}/results`);
  });

  it("recognizes a completed non-essay attempt after a lost final acknowledgement", async () => {
    submittedFixture();
    vi.mocked(submitExam).mockImplementationOnce(async () => {
      server.status = "submitted";
      server.recovery_revision = 10;
      throw new Error("Lost final acknowledgement");
    }).mockRejectedValueOnce(conflict());
    const { result } = await load();
    await act(async () => result.current.handleFinish());
    expect(replace).not.toHaveBeenCalled();
    await act(async () => result.current.handleFinish());
    expect(submitExam).toHaveBeenCalledTimes(2);
    expect(submitExam).toHaveBeenNthCalledWith(1, attemptId, "token-a", 9);
    expect(submitExam).toHaveBeenNthCalledWith(2, attemptId, "token-a", 9);
    expect(replace).toHaveBeenCalledExactlyOnceWith(`/exams/${attemptId}/results`);
    expect(saveExamDraft).not.toHaveBeenCalled();
  });

  it("does not confirm a different answer locked by another tab", async () => {
    vi.mocked(submitAnswer).mockImplementationOnce(async () => {
      server.questions[0].response = storedAnswer(["a"], null, true);
      server.recovery_revision = 6;
      throw conflict();
    });
    const { result } = await load();
    selectAnswer(result, "multiple_choice");
    act(() => result.current.handleSubmit());
    await waitFor(() => expect(result.current.isSubmitting).toBe(false));
    expect(result.current.isSubmitted).toBe(false);
    expect(result.current.currentSelected).toEqual(["b", "a"]);
    expect(result.current.submitError).toContain("another tab");
    expect(saveExamDraft).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
  });

  it("does not navigate to results when another tab changed a still-active attempt", async () => {
    submittedFixture();
    vi.mocked(submitExam).mockImplementationOnce(async () => {
      server.recovery_revision = 10;
      throw conflict();
    });
    const { result } = await load();
    await act(async () => result.current.handleFinish());
    expect(result.current.finishError).toContain("another tab");
    expect(result.current.isFinishing).toBe(false);
    expect(replace).not.toHaveBeenCalled();
    expect(saveExamDraft).not.toHaveBeenCalled();
  });
});
