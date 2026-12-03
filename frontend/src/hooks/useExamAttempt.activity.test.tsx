import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getExam } from "@/lib/exam-api";
import { saveExamDraft, saveExamPosition } from "@/lib/exam-recovery-api";
import type { ExamAttempt } from "@/types/exam-api.types";
import { useExamAttempt } from "./useExamAttempt";

const { replace, handleError } = vi.hoisted(() => ({
  replace: vi.fn(), handleError: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/features/auth/AuthProvider", () => ({
  useDemoSession: () => ({ token: "token-a", ready: true, handleError }),
}));
vi.mock("@/lib/exam-api", () => ({
  getExam: vi.fn(), submitAnswer: vi.fn(), setQuestionFlag: vi.fn(),
}));
vi.mock("@/lib/exam-recovery-api", () => ({
  saveExamDraft: vi.fn(), saveExamPosition: vi.fn(),
}));
vi.mock("@/lib/exam-submission", () => ({ submitExam: vi.fn() }));

const attemptId = "attempt-a";
function fixture(status: ExamAttempt["status"], answer: string): ExamAttempt {
  return {
    attempt_id: attemptId, certification_id: "cert", status,
    current_position: 1, question_count: 1,
    questions: [{
      id: "q1", position: 1, question_text: "Explain the algorithm",
      question_type: "short_answer", allows_multiple_answers: false,
      difficulty: "easy", images: [], options: [],
      response: {
        question_version_id: "q1", selected_option_ids: null,
        text_response: answer, is_submitted: status === "submitted",
        answered_at: "2026-11-27T20:00:00Z",
      },
    }],
  };
}

// Expose the public hook state without introducing any test-only production code.
function ExamProbe() {
  const exam = useExamAttempt(attemptId);
  return (
    <div>
      <output data-testid="load-status">{exam.loadStatus}</output>
      <output data-testid="attempt-submitted">{String(exam.isAttemptSubmitted)}</output>
      {exam.loadStatus === "ready" && exam.currentQuestion && (
        <p>{exam.textValue}</p>
      )}
    </div>
  );
}
function route(mode: "visible" | "hidden") {
  return <Activity mode={mode}><ExamProbe /></Activity>;
}

beforeEach(() => { vi.resetAllMocks(); });
afterEach(cleanup);

describe("JHEP-235 cached exam route lifecycle", () => {
  it.each(["in_progress", "submitted"] as const)(
    "requires fresh server state when a cached %s attempt is revealed",
    async (status) => {
      let resolveReload!: (value: ExamAttempt) => void;
      vi.mocked(getExam)
        .mockResolvedValueOnce(fixture(status, "Previous server answer"))
        .mockImplementationOnce(() => new Promise<ExamAttempt>((resolve) => {
          resolveReload = resolve;
        }));

      const { rerender } = render(route("visible"));
      await screen.findByText("Previous server answer");
      await act(async () => { rerender(route("hidden")); });
      await act(async () => { rerender(route("visible")); });
      await waitFor(() => expect(getExam).toHaveBeenCalledTimes(2));

      // Keep the reload unresolved: retained data must not masquerade as
      // authoritative state while the new queue/authorization is pending.
      const loadingStatus = screen.getByTestId("load-status").textContent;
      const exposedOldAnswer = screen.queryByText("Previous server answer") !== null;
      const exposedSubmittedStatus = screen.getByTestId("attempt-submitted").textContent;

      await act(async () => { resolveReload(fixture("submitted", "Current server answer")); });
      expect(await screen.findByText("Current server answer")).toBeTruthy();
      expect(screen.getByTestId("attempt-submitted")).toHaveTextContent("true");
      expect(saveExamDraft).not.toHaveBeenCalled();
      expect(saveExamPosition).not.toHaveBeenCalled();
      expect(loadingStatus).toBe("loading");
      expect(exposedOldAnswer).toBe(false);
      expect(exposedSubmittedStatus).toBe("false");
    },
  );
});
