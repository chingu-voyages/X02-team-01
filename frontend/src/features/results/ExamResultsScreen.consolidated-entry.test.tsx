import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ExamResultsScreen from "./ExamResultsScreen";
import { getExamResults } from "@/lib/exam-results";
import type { ExamResultsResponse } from "@/types/exam-api.types";
import { ApiError } from "@/lib/api-client";

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/features/exam-review/ExamReviewScreen", () => ({
  default: () => <p>Legacy question list</p>,
}));

vi.mock("@/lib/exam-results", () => ({ getExamResults: vi.fn() }));
const logout = vi.fn();
vi.mock("@/features/auth/AuthProvider", () => ({ useAuth: () => ({ logout }) }));
const attemptId = "11111111-1111-4111-8111-111111111111";
const versionId = "22222222-2222-4222-8222-222222222222";
const oldHref = `/exams/${attemptId}/review`;
const result: ExamResultsResponse = {
  attempt_id: attemptId,
  status: "submitted",
  correct_count: 0,
  incorrect_count: 0,
  score_percent: null,
  passing_score_percent: 70,
  passed: null,
  grading_complete: true,
  pending_manual_grading_count: 0,
  question_count: 1,
  questions: [],
  review_questions: [{
    question_version_id: versionId,
    position: 1,
    preview: "Original pinned question",
    status: "unanswered",
  }],
};

beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
});

describe("JHEP-237 consolidated review entry", () => {
  it("uses the same-page breakdown instead of the duplicate screen for a complete pinned list", async () => {
    vi.mocked(getExamResults).mockResolvedValueOnce(result);
    render(<ExamResultsScreen attemptId={attemptId} accessToken="token" reviewHref={oldHref} />);
    expect(await screen.findByRole("link", { name: "Review Answers" })).toHaveAttribute("href", "#question-breakdown");
    expect(screen.getByRole("region", { name: "Question breakdown" })).toHaveAttribute("id", "question-breakdown");
    expect(screen.getByRole("region", { name: "Question breakdown" })).toHaveAttribute("tabindex", "-1");
    expect(screen.getByText("Original pinned question")).toBeVisible();
    expect(screen.getByRole("link", { name: "Review question 1" })).toHaveAttribute("href", `${oldHref}/questions/${versionId}`);
    expect(getExamResults).toHaveBeenCalledTimes(1);
  });

  it.each([
    { reviewQuestions: undefined },
    { reviewQuestions: null },
    { reviewQuestions: [] },
  ])("retains the legacy entry for an incomplete pinned list: %j", async ({ reviewQuestions }) => {
    vi.mocked(getExamResults).mockResolvedValueOnce({ ...result, review_questions: reviewQuestions });
    render(<ExamResultsScreen attemptId={attemptId} accessToken="token" reviewHref={oldHref} />);
    expect(await screen.findByRole("link", { name: "Review Answers" })).toHaveAttribute("href", oldHref);
    expect(screen.queryByRole("region", { name: "Question breakdown" })).not.toBeInTheDocument();
  });

  it("does not create a review entry for a foreign configured route", async () => {
    vi.mocked(getExamResults).mockResolvedValueOnce(result);
    render(<ExamResultsScreen attemptId={attemptId} accessToken="token" reviewHref={`/exams/${versionId}/review`} />);
    await screen.findByRole("heading", { name: "Practice exam complete" });
    expect(screen.queryByRole("link", { name: "Review Answers" })).not.toBeInTheDocument();
  });
});

describe("JHEP-237 legacy review links", () => {
  function legacy(token = "token") {
    return <ExamResultsScreen attemptId={attemptId} accessToken={token} reviewHref={oldHref} legacyReviewEntry />;
  }

  it("replaces a legacy list URL only for complete authorized results", async () => {
    vi.mocked(getExamResults).mockResolvedValueOnce(result);
    render(legacy());
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/exams/${attemptId}/results#question-breakdown`));
    expect(screen.queryByText("Legacy question list")).not.toBeInTheDocument();
    expect(getExamResults).toHaveBeenCalledTimes(1);
  });

  it.each([
    { reviewQuestions: undefined },
    { reviewQuestions: null },
    { reviewQuestions: [] },
  ])("retains the historical fallback for incomplete data: %j", async ({ reviewQuestions }) => {
    vi.mocked(getExamResults).mockResolvedValueOnce({ ...result, review_questions: reviewQuestions });
    render(legacy());
    expect(await screen.findByText("Legacy question list")).toBeVisible();
    expect(replace).not.toHaveBeenCalled();
  });

  it("does not redirect or expose a list after an ownership denial", async () => {
    vi.mocked(getExamResults).mockRejectedValueOnce(new ApiError(404, "Exam attempt not found"));
    render(legacy());
    await screen.findByRole("alert");
    expect(replace).not.toHaveBeenCalled();
    expect(screen.queryByText("Legacy question list")).not.toBeInTheDocument();
  });

  it("ignores a late complete response after the access token changes", async () => {
    let resolveOld!: (value: ExamResultsResponse) => void;
    vi.mocked(getExamResults).mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockRejectedValueOnce(new ApiError(404, "Exam attempt not found"));
    const view = render(legacy("old-token"));
    view.rerender(legacy("new-token"));
    await screen.findByRole("alert");
    await act(async () => resolveOld(result));
    expect(replace).not.toHaveBeenCalled();
    expect(screen.queryByText("Legacy question list")).not.toBeInTheDocument();
  });

  it("focuses the actual breakdown after async results load on a deep link", async () => {
    window.history.replaceState(null, "", "#question-breakdown");
    vi.mocked(getExamResults).mockResolvedValueOnce(result);
    render(<ExamResultsScreen attemptId={attemptId} accessToken="token" reviewHref={oldHref} />);
    const section = await screen.findByRole("region", { name: "Question breakdown" });
    await waitFor(() => expect(section).toHaveFocus());
  });
});
